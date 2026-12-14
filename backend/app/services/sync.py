from __future__ import annotations

import json
from datetime import datetime
from typing import Any, Optional
from uuid import UUID

from fastapi import HTTPException
from sqlalchemy import or_, select
from sqlalchemy.orm import Session, joinedload

from app.core.security import utcnow
from app.models.entities import (
    Category,
    ItemStatus,
    Product,
    Profile,
    ShoppingItem,
    Store,
    SyncMutationLog,
    Unit,
    Urgency,
)
from app.schemas.sync import (
    MutationPayload,
    SyncCategoryOut,
    SyncItemOut,
    SyncMutationIn,
    SyncMutationResult,
    SyncProductOut,
    SyncProfileOut,
    SyncPullOut,
    SyncPushOut,
    SyncStoreOut,
)


def _aware(dt: Optional[datetime]) -> Optional[datetime]:
    if dt is None:
        return None
    if dt.tzinfo is None:
        from datetime import timezone

        return dt.replace(tzinfo=timezone.utc)
    return dt


def _store_out(s: Store) -> SyncStoreOut:
    data = SyncStoreOut.model_validate(s)
    if getattr(s, "logo_path", None):
        data.logo_url = f"/api/media/{str(s.logo_path).lstrip('/')}"
    return data


def _category_out(c: Category) -> SyncCategoryOut:
    return SyncCategoryOut.model_validate(c)


def _profile_out(p: Profile) -> SyncProfileOut:
    return SyncProfileOut.model_validate(p)


def _product_out(p: Product) -> SyncProductOut:
    data = SyncProductOut.model_validate(p)
    if p.image_path:
        data.image_url = f"/api/media/{p.image_path.lstrip('/')}"
    return data


def _item_out(item: ShoppingItem) -> SyncItemOut:
    return SyncItemOut(
        id=item.id,
        sync_uuid=item.sync_uuid,
        name=item.name,
        quantity=item.quantity,
        unit=item.unit,
        urgency=item.urgency,
        status=item.status,
        notes=item.notes,
        store_id=item.store_id,
        category_id=item.category_id,
        product_id=item.product_id,
        requester_id=item.requester_id,
        buyer_id=item.buyer_id,
        price=item.price,
        not_found_at=item.not_found_at,
        purchased_at=item.purchased_at,
        archived_at=item.archived_at,
        version=item.version,
        updated_at=item.updated_at,
        deleted_at=item.deleted_at,
        created_at=item.created_at,
        store_name=item.store.name if item.store else None,
        category_name=item.category.name if item.category else None,
        requester_name=item.requester.name if item.requester else None,
        buyer_name=item.buyer.name if item.buyer else None,
    )


def pull(db: Session, since: Optional[datetime] = None) -> SyncPullOut:
    now = utcnow()
    since = _aware(since)

    def fetch(model):
        q = select(model)
        if since is not None:
            q = q.where(or_(model.updated_at > since, model.deleted_at > since))
        return list(db.scalars(q).unique())

    items_q = select(ShoppingItem).options(
        joinedload(ShoppingItem.store),
        joinedload(ShoppingItem.category),
        joinedload(ShoppingItem.requester),
        joinedload(ShoppingItem.buyer),
    )
    if since is not None:
        items_q = items_q.where(
            or_(ShoppingItem.updated_at > since, ShoppingItem.deleted_at > since)
        )
    items = list(db.scalars(items_q).unique())

    return SyncPullOut(
        server_time=now,
        since=since,
        stores=[_store_out(s) for s in fetch(Store)],
        categories=[_category_out(c) for c in fetch(Category)],
        profiles=[_profile_out(p) for p in fetch(Profile)],
        products=[_product_out(p) for p in fetch(Product)],
        items=[_item_out(i) for i in items],
    )


def _entity_dict(entity_type: str, entity: Any) -> dict[str, Any]:
    if entity_type == "item":
        return _item_out(entity).model_dump(mode="json")
    if entity_type == "store":
        return _store_out(entity).model_dump(mode="json")
    if entity_type == "category":
        return _category_out(entity).model_dump(mode="json")
    if entity_type == "profile":
        return _profile_out(entity).model_dump(mode="json")
    if entity_type == "product":
        return _product_out(entity).model_dump(mode="json")
    return {}


def _resolve_store_id(db: Session, payload: MutationPayload) -> Optional[int]:
    if payload.store_id is not None:
        return payload.store_id
    if payload.store_sync_uuid is not None:
        store = db.scalar(select(Store).where(Store.sync_uuid == payload.store_sync_uuid))
        return store.id if store else None
    return None


def _resolve_category_id(db: Session, payload: MutationPayload) -> Optional[int]:
    if payload.category_id is not None:
        return payload.category_id
    if payload.category_sync_uuid is not None:
        cat = db.scalar(select(Category).where(Category.sync_uuid == payload.category_sync_uuid))
        return cat.id if cat else None
    return None


def _lww_client_wins(server_updated: datetime, client_updated: datetime) -> bool:
    return _aware(client_updated) >= _aware(server_updated)  # type: ignore[operator]


def _get_by_uuid(db: Session, entity_type: str, sync_uuid: UUID):
    model = {
        "item": ShoppingItem,
        "store": Store,
        "category": Category,
        "profile": Profile,
        "product": Product,
    }[entity_type]
    return db.scalar(select(model).where(model.sync_uuid == sync_uuid))


def _apply_item_fields(item: ShoppingItem, payload: MutationPayload, db: Session) -> None:
    if payload.name is not None:
        item.name = payload.name.strip()
    if payload.quantity is not None:
        item.quantity = payload.quantity.strip()
    if payload.unit is not None:
        item.unit = payload.unit
    if payload.urgency is not None:
        item.urgency = payload.urgency
    if payload.status is not None:
        item.status = payload.status
    if payload.notes is not None:
        item.notes = payload.notes.strip() if payload.notes else None
    store_id = _resolve_store_id(db, payload)
    if store_id is not None:
        item.store_id = store_id
    if (
        payload.category_id is not None
        or payload.category_sync_uuid is not None
        or "category_id" in payload.model_fields_set
    ):
        item.category_id = _resolve_category_id(db, payload)
    if payload.product_id is not None:
        item.product_id = payload.product_id
    if payload.price is not None:
        item.price = payload.price
    if payload.requester_id is not None:
        item.requester_id = payload.requester_id
    if payload.buyer_id is not None:
        item.buyer_id = payload.buyer_id


def _create_item(db: Session, sync_uuid: UUID, payload: MutationPayload, actor: Profile) -> ShoppingItem:
    store_id = _resolve_store_id(db, payload)
    if store_id is None:
        raise HTTPException(status_code=400, detail="store_id erforderlich für neuen Artikel.")
    store = db.get(Store, store_id)
    if store is None:
        raise HTTPException(status_code=400, detail="Geschäft nicht gefunden.")
    item = ShoppingItem(
        sync_uuid=sync_uuid,
        name=(payload.name or "Artikel").strip(),
        quantity=(payload.quantity or "1").strip(),
        unit=payload.unit or Unit.stueck,
        urgency=payload.urgency or Urgency.normal,
        status=payload.status or ItemStatus.open,
        notes=payload.notes.strip() if payload.notes else None,
        store_id=store_id,
        category_id=_resolve_category_id(db, payload),
        product_id=payload.product_id,
        requester_id=payload.requester_id or actor.id,
        buyer_id=payload.buyer_id,
        price=payload.price,
        version=1,
    )
    db.add(item)
    db.flush()
    return item


def _apply_mutation(
    db: Session, mutation: SyncMutationIn, actor: Profile
) -> SyncMutationResult:
    existing_log = db.scalar(
        select(SyncMutationLog).where(
            SyncMutationLog.client_mutation_id == mutation.client_mutation_id
        )
    )
    if existing_log is not None:
        entity = _get_by_uuid(db, mutation.entity_type, mutation.sync_uuid)
        return SyncMutationResult(
            client_mutation_id=mutation.client_mutation_id,
            status="duplicate",
            reason="Bereits angewendet (idempotent).",
            entity_type=mutation.entity_type,
            sync_uuid=mutation.sync_uuid,
            version=entity.version if entity else None,
            entity=_entity_dict(mutation.entity_type, entity) if entity else (
                json.loads(existing_log.result_json) if existing_log.result_json else None
            ),
        )

    entity = _get_by_uuid(db, mutation.entity_type, mutation.sync_uuid)
    now = utcnow()

    # Profiles are server-authoritative for role/PIN; clients may not upsert/delete them.
    if mutation.entity_type == "profile":
        return SyncMutationResult(
            client_mutation_id=mutation.client_mutation_id,
            status="error",
            reason="Profile werden nur per Pull synchronisiert.",
            entity_type=mutation.entity_type,
            sync_uuid=mutation.sync_uuid,
        )

    if mutation.op == "delete":
        if entity is None:
            # Already gone — treat as applied for idempotency of offline deletes
            result = SyncMutationResult(
                client_mutation_id=mutation.client_mutation_id,
                status="applied",
                reason="Nicht vorhanden (bereits gelöscht).",
                entity_type=mutation.entity_type,
                sync_uuid=mutation.sync_uuid,
            )
            _log_mutation(db, mutation, result)
            return result
        if not _lww_client_wins(entity.updated_at, mutation.client_updated_at):
            return SyncMutationResult(
                client_mutation_id=mutation.client_mutation_id,
                status="conflict",
                reason="Server hat neuere Version (LWW).",
                entity_type=mutation.entity_type,
                sync_uuid=mutation.sync_uuid,
                version=entity.version,
                entity=_entity_dict(mutation.entity_type, entity),
            )
        entity.deleted_at = now
        entity.updated_at = now
        entity.version += 1
        if mutation.entity_type == "item" and isinstance(entity, ShoppingItem):
            from datetime import timedelta

            from app.services import auth as auth_service

            meta = auth_service.get_or_create_meta(db)
            entity.purge_after = now + timedelta(days=meta.trash_retention_days)
        db.flush()
        result = SyncMutationResult(
            client_mutation_id=mutation.client_mutation_id,
            status="applied",
            entity_type=mutation.entity_type,
            sync_uuid=mutation.sync_uuid,
            version=entity.version,
            entity=_entity_dict(mutation.entity_type, entity),
        )
        _log_mutation(db, mutation, result)
        return result

    # Special item ops
    if mutation.entity_type == "item" and mutation.op in ("purchase", "not_found", "archive"):
        if entity is None:
            entity = _create_item(db, mutation.sync_uuid, mutation.payload, actor)
        elif not _lww_client_wins(entity.updated_at, mutation.client_updated_at):
            return SyncMutationResult(
                client_mutation_id=mutation.client_mutation_id,
                status="conflict",
                reason="Server hat neuere Version (LWW).",
                entity_type=mutation.entity_type,
                sync_uuid=mutation.sync_uuid,
                version=entity.version,
                entity=_entity_dict(mutation.entity_type, entity),
            )
        assert isinstance(entity, ShoppingItem)
        if mutation.op == "purchase":
            entity.status = ItemStatus.purchased
            entity.buyer_id = actor.id
            entity.purchased_at = mutation.client_updated_at
            entity.not_found_at = None
            if mutation.payload.price is not None:
                entity.price = mutation.payload.price
        elif mutation.op == "not_found":
            entity.status = ItemStatus.not_found
            entity.not_found_at = mutation.client_updated_at
        elif mutation.op == "archive":
            entity.status = ItemStatus.archived
            entity.archived_at = mutation.client_updated_at
        entity.updated_at = now
        entity.version += 1
        entity.deleted_at = None
        db.flush()
        # reload relationships
        entity = db.scalar(
            select(ShoppingItem)
            .options(
                joinedload(ShoppingItem.store),
                joinedload(ShoppingItem.category),
                joinedload(ShoppingItem.requester),
                joinedload(ShoppingItem.buyer),
            )
            .where(ShoppingItem.id == entity.id)
        )
        result = SyncMutationResult(
            client_mutation_id=mutation.client_mutation_id,
            status="applied",
            entity_type=mutation.entity_type,
            sync_uuid=mutation.sync_uuid,
            version=entity.version if entity else None,
            entity=_entity_dict(mutation.entity_type, entity) if entity else None,
        )
        _log_mutation(db, mutation, result)
        return result

    if mutation.op != "upsert":
        return SyncMutationResult(
            client_mutation_id=mutation.client_mutation_id,
            status="error",
            reason=f"Unbekannte Operation: {mutation.op}",
            entity_type=mutation.entity_type,
            sync_uuid=mutation.sync_uuid,
        )

    # Upsert
    if entity is not None and not _lww_client_wins(entity.updated_at, mutation.client_updated_at):
        return SyncMutationResult(
            client_mutation_id=mutation.client_mutation_id,
            status="conflict",
            reason="Server hat neuere Version (LWW).",
            entity_type=mutation.entity_type,
            sync_uuid=mutation.sync_uuid,
            version=entity.version,
            entity=_entity_dict(mutation.entity_type, entity),
        )

    payload = mutation.payload
    if mutation.entity_type == "item":
        if entity is None:
            entity = _create_item(db, mutation.sync_uuid, payload, actor)
        else:
            assert isinstance(entity, ShoppingItem)
            _apply_item_fields(entity, payload, db)
            entity.deleted_at = None
            entity.version += 1
            entity.updated_at = now
    elif mutation.entity_type == "store":
        if entity is None:
            entity = Store(
                sync_uuid=mutation.sync_uuid,
                name=(payload.name or "Geschäft").strip(),
                sort_order=payload.sort_order or 0,
                is_active=True if payload.is_active is None else payload.is_active,
                version=1,
            )
            db.add(entity)
        else:
            assert isinstance(entity, Store)
            if payload.name is not None:
                entity.name = payload.name.strip()
            if payload.sort_order is not None:
                entity.sort_order = payload.sort_order
            if payload.is_active is not None:
                entity.is_active = payload.is_active
            entity.deleted_at = None
            entity.version += 1
            entity.updated_at = now
    elif mutation.entity_type == "category":
        if entity is None:
            entity = Category(
                sync_uuid=mutation.sync_uuid,
                name=(payload.name or "Kategorie").strip(),
                sort_order=payload.sort_order or 0,
                is_active=True if payload.is_active is None else payload.is_active,
                version=1,
            )
            db.add(entity)
        else:
            assert isinstance(entity, Category)
            if payload.name is not None:
                entity.name = payload.name.strip()
            if payload.sort_order is not None:
                entity.sort_order = payload.sort_order
            if payload.is_active is not None:
                entity.is_active = payload.is_active
            entity.deleted_at = None
            entity.version += 1
            entity.updated_at = now
    elif mutation.entity_type == "product":
        if entity is None:
            entity = Product(
                sync_uuid=mutation.sync_uuid,
                name=(payload.name or "Produkt").strip(),
                default_unit=payload.default_unit or Unit.stueck,
                category_id=payload.category_id,
                preferred_store_id=payload.preferred_store_id,
                barcode=payload.barcode,
                notes=payload.notes,
                is_active=True if payload.is_active is None else payload.is_active,
                version=1,
            )
            db.add(entity)
        else:
            assert isinstance(entity, Product)
            if payload.name is not None:
                entity.name = payload.name.strip()
            if payload.default_unit is not None:
                entity.default_unit = payload.default_unit
            if payload.category_id is not None:
                entity.category_id = payload.category_id
            if payload.preferred_store_id is not None:
                entity.preferred_store_id = payload.preferred_store_id
            if payload.barcode is not None:
                entity.barcode = payload.barcode or None
            if payload.notes is not None:
                entity.notes = payload.notes
            if payload.is_active is not None:
                entity.is_active = payload.is_active
            entity.deleted_at = None
            entity.version += 1
            entity.updated_at = now

    db.flush()
    if mutation.entity_type == "item" and entity is not None:
        entity = db.scalar(
            select(ShoppingItem)
            .options(
                joinedload(ShoppingItem.store),
                joinedload(ShoppingItem.category),
                joinedload(ShoppingItem.requester),
                joinedload(ShoppingItem.buyer),
            )
            .where(ShoppingItem.id == entity.id)
        )

    result = SyncMutationResult(
        client_mutation_id=mutation.client_mutation_id,
        status="applied",
        entity_type=mutation.entity_type,
        sync_uuid=mutation.sync_uuid,
        version=getattr(entity, "version", None),
        entity=_entity_dict(mutation.entity_type, entity) if entity else None,
    )
    _log_mutation(db, mutation, result)
    return result


def _log_mutation(db: Session, mutation: SyncMutationIn, result: SyncMutationResult) -> None:
    db.add(
        SyncMutationLog(
            client_mutation_id=mutation.client_mutation_id,
            entity_type=mutation.entity_type,
            sync_uuid=mutation.sync_uuid,
            op=mutation.op,
            result_json=json.dumps(result.entity) if result.entity else None,
            applied_at=utcnow(),
        )
    )


def push(db: Session, mutations: list[SyncMutationIn], actor: Profile) -> SyncPushOut:
    results: list[SyncMutationResult] = []
    for mutation in mutations:
        try:
            results.append(_apply_mutation(db, mutation, actor))
        except HTTPException as exc:
            results.append(
                SyncMutationResult(
                    client_mutation_id=mutation.client_mutation_id,
                    status="error",
                    reason=str(exc.detail),
                    entity_type=mutation.entity_type,
                    sync_uuid=mutation.sync_uuid,
                )
            )
        except Exception as exc:  # noqa: BLE001 — surface to client per mutation
            results.append(
                SyncMutationResult(
                    client_mutation_id=mutation.client_mutation_id,
                    status="error",
                    reason=str(exc),
                    entity_type=mutation.entity_type,
                    sync_uuid=mutation.sync_uuid,
                )
            )
    db.commit()
    return SyncPushOut(server_time=utcnow(), results=results)
