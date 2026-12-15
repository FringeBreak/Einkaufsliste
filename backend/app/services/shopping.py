from __future__ import annotations

from datetime import timedelta
from decimal import Decimal

from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session, joinedload

from app.core.security import utcnow
from app.models.entities import (
    Category,
    ItemStatus,
    Product,
    Profile,
    ShoppingItem,
    ShoppingSession,
    Store,
    Urgency,
)
from app.services.products import _public_image_url
from app.schemas.common import ProfileBrief, StoreSummaryOut
from app.schemas.phase2 import ItemOutV2, ShoppingModeOut, ShoppingPresenceOut
from app.services import audit as audit_service
from app.services.permissions import assert_guest_may_shop


def item_to_out_v2(item: ShoppingItem) -> ItemOutV2:
    product = getattr(item, "product", None)
    image_url = _public_image_url(product) if isinstance(product, Product) else None
    return ItemOutV2(
        id=item.id,
        sync_uuid=item.sync_uuid,
        name=item.name,
        quantity=item.quantity,
        unit=item.unit,
        urgency=item.urgency,
        status=item.status,
        notes=item.notes,
        store_id=item.store_id,
        store_name=item.store.name if item.store else None,
        requester=ProfileBrief.model_validate(item.requester) if item.requester else None,
        buyer=ProfileBrief.model_validate(item.buyer) if item.buyer else None,
        purchased_at=item.purchased_at,
        archived_at=item.archived_at,
        created_at=item.created_at,
        updated_at=item.updated_at,
        version=item.version,
        category_id=item.category_id,
        category_name=item.category.name if item.category else None,
        price=item.price,
        not_found_at=item.not_found_at,
        product_id=item.product_id,
        image_url=image_url,
    )


def _item_query(db: Session):
    return (
        select(ShoppingItem)
        .options(
            joinedload(ShoppingItem.store),
            joinedload(ShoppingItem.requester),
            joinedload(ShoppingItem.buyer),
            joinedload(ShoppingItem.category),
            joinedload(ShoppingItem.product),
        )
        .where(ShoppingItem.deleted_at.is_(None))
    )


def active_presence(db: Session) -> list[ShoppingPresenceOut]:
    cutoff = utcnow() - timedelta(minutes=30)
    rows = db.scalars(
        select(ShoppingSession)
        .where(ShoppingSession.ended_at.is_(None), ShoppingSession.last_seen_at >= cutoff)
        .order_by(ShoppingSession.started_at.asc())
    ).all()
    out: list[ShoppingPresenceOut] = []
    for s in rows:
        profile = db.get(Profile, s.profile_id)
        store = db.get(Store, s.store_id)
        if not profile or not store:
            continue
        out.append(
            ShoppingPresenceOut(
                session_id=s.id,
                profile=ProfileBrief.model_validate(profile),
                store_id=store.id,
                store_name=store.name,
                started_at=s.started_at,
                last_seen_at=s.last_seen_at,
            )
        )
    return out


def start_shopping(
    db: Session, profile: Profile, store_id: int, *, quiet: bool = False
) -> ShoppingSession:
    assert_guest_may_shop(db, profile)
    store = db.get(Store, store_id)
    if store is None or not store.is_active or store.deleted_at is not None:
        raise HTTPException(status_code=404, detail="Geschäft nicht gefunden.")

    # End other active sessions for this profile (one active shop at a time per person)
    for existing in db.scalars(
        select(ShoppingSession).where(
            ShoppingSession.profile_id == profile.id,
            ShoppingSession.ended_at.is_(None),
        )
    ):
        existing.ended_at = utcnow()

    session = ShoppingSession(
        profile_id=profile.id,
        store_id=store.id,
        started_at=utcnow(),
        last_seen_at=utcnow(),
    )
    db.add(session)
    audit_service.log_action(
        db,
        actor=profile,
        action="shopping_start",
        entity_type="store",
        entity_id=store.id,
        detail=store.name if not quiet else f"{store.name} (quiet)",
    )
    db.commit()
    db.refresh(session)
    if not quiet:
        try:
            from app.services import push as push_service

            push_service.notify_shopping_started(
                db,
                profile_name=profile.name,
                store_name=store.name,
                actor_id=profile.id,
            )
        except Exception:  # noqa: BLE001
            pass
    return session


def heartbeat(db: Session, profile: Profile, session_id: int) -> ShoppingSession:
    session = db.get(ShoppingSession, session_id)
    if session is None or session.profile_id != profile.id or session.ended_at is not None:
        raise HTTPException(status_code=404, detail="Einkaufssitzung nicht gefunden.")
    session.last_seen_at = utcnow()
    db.commit()
    db.refresh(session)
    return session


def end_shopping(db: Session, profile: Profile, session_id: int | None = None) -> None:
    q = select(ShoppingSession).where(
        ShoppingSession.profile_id == profile.id,
        ShoppingSession.ended_at.is_(None),
    )
    if session_id is not None:
        q = q.where(ShoppingSession.id == session_id)
    for session in db.scalars(q):
        session.ended_at = utcnow()
        audit_service.log_action(
            db,
            actor=profile,
            action="shopping_end",
            entity_type="store",
            entity_id=session.store_id,
        )
    db.commit()


def shopping_mode(db: Session, profile: Profile, store_id: int) -> ShoppingModeOut:
    store = db.get(Store, store_id)
    if store is None:
        raise HTTPException(status_code=404, detail="Geschäft nicht gefunden.")

    # Prefer caller's active session for this store; create soft presence view without forcing start
    session = db.scalar(
        select(ShoppingSession).where(
            ShoppingSession.profile_id == profile.id,
            ShoppingSession.store_id == store_id,
            ShoppingSession.ended_at.is_(None),
        )
    )
    if session is None:
        raise HTTPException(status_code=400, detail="Bitte zuerst Einkaufsmodus starten.")

    session.last_seen_at = utcnow()
    db.commit()

    items = list(
        db.scalars(
            _item_query(db)
            .where(
                ShoppingItem.store_id == store_id,
                ShoppingItem.status.in_([ItemStatus.open, ItemStatus.not_found]),
            )
        ).unique()
    )

    def sort_key(i: ShoppingItem):
        cat_order = i.category.sort_order if i.category else 9999
        urg = {Urgency.urgent: 0, Urgency.soon: 1, Urgency.normal: 2}[i.urgency]
        return (cat_order, urg, i.name.lower())

    items.sort(key=sort_key)
    categories = list(
        db.scalars(
            select(Category)
            .where(Category.is_active.is_(True), Category.deleted_at.is_(None))
            .order_by(Category.sort_order.asc(), Category.name.asc())
        )
    )
    from app.schemas.phase2 import CategoryOut

    return ShoppingModeOut(
        store_id=store.id,
        store_name=store.name,
        session_id=session.id,
        items=[item_to_out_v2(i) for i in items],
        presence=active_presence(db),
        categories=[CategoryOut.model_validate(c) for c in categories],
    )


def purchase_with_price(
    db: Session, item_id: int, buyer: Profile, price: Decimal | None
) -> ShoppingItem:
    item = db.scalar(_item_query(db).where(ShoppingItem.id == item_id))
    if item is None:
        raise HTTPException(status_code=404, detail="Artikel nicht gefunden.")
    if item.status not in (ItemStatus.open, ItemStatus.not_found):
        raise HTTPException(status_code=400, detail="Artikel ist nicht offen.")
    item.status = ItemStatus.purchased
    item.buyer_id = buyer.id
    item.purchased_at = utcnow()
    item.not_found_at = None
    if price is not None:
        item.price = price
    item.version += 1
    audit_service.log_action(
        db,
        actor=buyer,
        action="item_purchase",
        entity_type="item",
        entity_id=item.id,
        detail=f"{item.name}" + (f" @ {price}" if price is not None else ""),
    )
    db.commit()
    return db.scalar(_item_query(db).where(ShoppingItem.id == item_id))  # type: ignore[return-value]


def mark_not_found(db: Session, item_id: int, profile: Profile) -> ShoppingItem:
    item = db.scalar(_item_query(db).where(ShoppingItem.id == item_id))
    if item is None:
        raise HTTPException(status_code=404, detail="Artikel nicht gefunden.")
    if item.status not in (ItemStatus.open, ItemStatus.not_found):
        raise HTTPException(status_code=400, detail="Artikel ist nicht offen.")
    item.status = ItemStatus.not_found
    item.not_found_at = utcnow()
    item.version += 1
    audit_service.log_action(
        db,
        actor=profile,
        action="item_not_found",
        entity_type="item",
        entity_id=item.id,
        detail=item.name,
    )
    db.commit()
    return db.scalar(_item_query(db).where(ShoppingItem.id == item_id))  # type: ignore[return-value]


def home_with_presence(db: Session):
    from app.services.items import home_dashboard, store_summaries

    base = home_dashboard(db)
    urgent = []
    upcoming = []
    open_items = []
    for raw in base.urgent_items:
        item = db.scalar(_item_query(db).where(ShoppingItem.id == raw.id))
        if item:
            urgent.append(item_to_out_v2(item))
    for raw in base.upcoming_items:
        item = db.scalar(_item_query(db).where(ShoppingItem.id == raw.id))
        if item:
            upcoming.append(item_to_out_v2(item))
    for raw in getattr(base, "open_items", []) or []:
        item = db.scalar(_item_query(db).where(ShoppingItem.id == raw.id))
        if item:
            open_items.append(item_to_out_v2(item))
    return {
        "urgent_items": urgent,
        "upcoming_items": upcoming,
        "open_items": open_items,
        "stores": store_summaries(db),
        "online": True,
        "sync_status": "synced",
        "sync_message": "Offline-Sync bereit.",
        "presence": active_presence(db),
    }
