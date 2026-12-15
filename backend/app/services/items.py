from __future__ import annotations

from datetime import timedelta

from fastapi import HTTPException
from sqlalchemy import case, func, select
from sqlalchemy.orm import Session, joinedload

from app.core.security import utcnow
from app.models.entities import ItemStatus, Product, Profile, ShoppingItem, Store, Urgency
from app.schemas.common import (
    HomeOut,
    ItemCreateIn,
    ItemOut,
    ItemUpdateIn,
    ProfileBrief,
    StoreSummaryOut,
)
from app.services import auth as auth_service
from app.services.permissions import assert_guest_may_add
from app.services.products import _public_image_url


def _store_logo_url(store: Store) -> str | None:
    path = getattr(store, "logo_path", None)
    if path:
        return f"/api/media/{str(path).lstrip('/')}"
    return None


def item_to_out(item: ShoppingItem) -> ItemOut:
    product = getattr(item, "product", None)
    image_url = _public_image_url(product) if isinstance(product, Product) else None
    return ItemOut(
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
        product_id=item.product_id,
        image_url=image_url,
    )


def _item_query(db: Session):
    return select(ShoppingItem).options(
        joinedload(ShoppingItem.store),
        joinedload(ShoppingItem.requester),
        joinedload(ShoppingItem.buyer),
        joinedload(ShoppingItem.product),
    ).where(ShoppingItem.deleted_at.is_(None))


def create_item(db: Session, data: ItemCreateIn, requester: Profile) -> ShoppingItem:
    assert_guest_may_add(db, requester)
    store = db.get(Store, data.store_id)
    if store is None or store.deleted_at is not None or not store.is_active:
        raise HTTPException(status_code=400, detail="Geschäft nicht gefunden.")

    item = ShoppingItem(
        name=data.name.strip(),
        quantity=data.quantity.strip(),
        unit=data.unit,
        urgency=data.urgency,
        notes=data.notes.strip() if data.notes else None,
        store_id=store.id,
        category_id=data.category_id,
        product_id=data.product_id,
        requester_id=requester.id,
        status=ItemStatus.open,
    )
    db.add(item)
    db.commit()
    db.refresh(item)
    item = db.scalar(_item_query(db).where(ShoppingItem.id == item.id))  # type: ignore[assignment]
    if item and item.urgency == Urgency.urgent:
        try:
            from app.services import push as push_service

            push_service.notify_urgent_item(
                db,
                item_name=item.name,
                store_name=item.store.name if item.store else "Geschäft",
                actor_id=requester.id,
            )
        except Exception:  # noqa: BLE001 — never break create on push failure
            pass
    return item  # type: ignore[return-value]


def list_items(
    db: Session,
    *,
    store_id: int | None = None,
    status: ItemStatus | None = ItemStatus.open,
) -> list[ShoppingItem]:
    q = _item_query(db)
    if store_id is not None:
        q = q.where(ShoppingItem.store_id == store_id)
    if status is not None:
        q = q.where(ShoppingItem.status == status)
    urgency_rank = case(
        (ShoppingItem.urgency == Urgency.urgent, 0),
        (ShoppingItem.urgency == Urgency.soon, 1),
        else_=2,
    )
    q = q.order_by(urgency_rank.asc(), ShoppingItem.created_at.desc())
    return list(db.scalars(q).unique())


def get_item(db: Session, item_id: int) -> ShoppingItem:
    item = db.scalar(_item_query(db).where(ShoppingItem.id == item_id))
    if item is None:
        raise HTTPException(status_code=404, detail="Artikel nicht gefunden.")
    return item


def update_item(db: Session, item_id: int, data: ItemUpdateIn) -> ShoppingItem:
    item = get_item(db, item_id)
    payload = data.model_dump(exclude_unset=True)
    if "store_id" in payload:
        store = db.get(Store, payload["store_id"])
        if store is None or store.deleted_at is not None:
            raise HTTPException(status_code=400, detail="Geschäft nicht gefunden.")
    for key, value in payload.items():
        if isinstance(value, str):
            value = value.strip()
        setattr(item, key, value)
    item.version += 1
    db.commit()
    return get_item(db, item_id)


def mark_purchased(db: Session, item_id: int, buyer: Profile) -> ShoppingItem:
    item = get_item(db, item_id)
    if item.status not in (ItemStatus.open, ItemStatus.not_found):
        raise HTTPException(status_code=400, detail="Artikel ist nicht offen.")
    item.status = ItemStatus.purchased
    item.buyer_id = buyer.id
    item.purchased_at = utcnow()
    item.not_found_at = None
    item.version += 1
    db.commit()
    return get_item(db, item_id)


def archive_item(db: Session, item_id: int) -> ShoppingItem:
    item = get_item(db, item_id)
    item.status = ItemStatus.archived
    item.archived_at = utcnow()
    item.version += 1
    db.commit()
    return get_item(db, item_id)


def soft_delete_item(db: Session, item_id: int) -> None:
    item = get_item(db, item_id)
    meta = auth_service.get_or_create_meta(db)
    now = utcnow()
    item.deleted_at = now
    item.purge_after = now + timedelta(days=meta.trash_retention_days)
    item.version += 1
    db.commit()


def store_summaries(db: Session) -> list[StoreSummaryOut]:
    stores = list(
        db.scalars(
            select(Store)
            .where(Store.is_active.is_(True), Store.deleted_at.is_(None))
            .order_by(Store.sort_order.asc(), Store.name.asc())
        )
    )
    open_counts = dict(
        db.execute(
            select(ShoppingItem.store_id, func.count())
            .where(
                ShoppingItem.status.in_([ItemStatus.open, ItemStatus.not_found]),
                ShoppingItem.deleted_at.is_(None),
            )
            .group_by(ShoppingItem.store_id)
        ).all()
    )
    urgent_counts = dict(
        db.execute(
            select(ShoppingItem.store_id, func.count())
            .where(
                ShoppingItem.status.in_([ItemStatus.open, ItemStatus.not_found]),
                ShoppingItem.urgency == Urgency.urgent,
                ShoppingItem.deleted_at.is_(None),
            )
            .group_by(ShoppingItem.store_id)
        ).all()
    )
    return [
        StoreSummaryOut(
            id=s.id,
            sync_uuid=s.sync_uuid,
            name=s.name,
            logo_key=getattr(s, "logo_key", None),
            logo_url=_store_logo_url(s),
            sort_order=s.sort_order,
            open_count=int(open_counts.get(s.id, 0)),
            urgent_count=int(urgent_counts.get(s.id, 0)),
            is_active=s.is_active,
        )
        for s in stores
    ]


def home_dashboard(db: Session) -> HomeOut:
    open_all = list_items(db, status=ItemStatus.open)
    urgent_items = [item_to_out(i) for i in open_all if i.urgency == Urgency.urgent][:20]
    upcoming_items = [item_to_out(i) for i in open_all if i.urgency == Urgency.soon][:20]
    open_items = [item_to_out(i) for i in open_all][:40]
    return HomeOut(
        urgent_items=urgent_items,
        upcoming_items=upcoming_items,
        open_items=open_items,
        stores=store_summaries(db),
        online=True,
        sync_status="synced",
        sync_message="Offline-Sync bereit.",
    )
