from fastapi import APIRouter, Body, Depends, File, UploadFile
from sqlalchemy.orm import Session

from app.api.deps import extract_token, get_current_profile
from app.core.db import get_db
from app.models.entities import Profile, ProfileRole
from app.schemas.common import ProfileOut, StoreSummaryOut
from app.services.items import _store_logo_url
from app.schemas.phase2 import (
    AdminPinSetIn,
    AdminStatusOut,
    AdminUnlockIn,
    AuditOut,
    CatalogImportStoreIn,
    CategoryIn,
    CategoryOut,
    ConfirmIn,
    GuestRightsIn,
    PinResetIn,
    ProductIn,
    ProductOut,
    ProfileCreateIn,
    ProfileUpdateIn,
    StoreAdminIn,
    StoreAltIn,
    StoreAltOut,
)
from app.services import admin as admin_service
from app.services import auth as auth_service
from app.services import items as items_service

router = APIRouter(prefix="/api/admin", tags=["admin"])


def _guard(
    db: Session,
    profile: Profile,
    token: str | None,
) -> None:
    admin_service.require_admin_unlocked(db, profile, token)


@router.get("/status", response_model=AdminStatusOut)
def status(
    db: Session = Depends(get_db),
    profile: Profile = Depends(get_current_profile),
    token: str | None = Depends(extract_token),
) -> AdminStatusOut:
    if profile.role != ProfileRole.admin:
        from fastapi import HTTPException

        raise HTTPException(status_code=403, detail="Nur Administratoren.")
    return AdminStatusOut(**admin_service.system_status(db, token))


@router.post("/pin")
def set_pin(
    payload: AdminPinSetIn,
    db: Session = Depends(get_db),
    profile: Profile = Depends(get_current_profile),
) -> dict:
    admin_service.set_admin_pin(db, profile, payload.pin, payload.pin_confirm)
    return {"status": "ok"}


@router.post("/unlock")
def unlock(
    payload: AdminUnlockIn,
    db: Session = Depends(get_db),
    profile: Profile = Depends(get_current_profile),
    token: str | None = Depends(extract_token),
) -> dict:
    admin_service.unlock_admin(db, profile, token, payload.pin)
    return {"status": "ok"}


@router.put("/guest-rights")
def guest_rights(
    payload: GuestRightsIn,
    db: Session = Depends(get_db),
    profile: Profile = Depends(get_current_profile),
    token: str | None = Depends(extract_token),
) -> dict:
    _guard(db, profile, token)
    admin_service.update_guest_rights(db, profile, payload)
    return {"status": "ok"}


@router.get("/profiles", response_model=list[ProfileOut])
def profiles(
    db: Session = Depends(get_db),
    profile: Profile = Depends(get_current_profile),
    token: str | None = Depends(extract_token),
) -> list[ProfileOut]:
    _guard(db, profile, token)
    return [auth_service.profile_to_out(p) for p in admin_service.list_profiles_admin(db)]


@router.post("/profiles", response_model=ProfileOut)
def create_profile(
    payload: ProfileCreateIn,
    db: Session = Depends(get_db),
    profile: Profile = Depends(get_current_profile),
    token: str | None = Depends(extract_token),
) -> ProfileOut:
    _guard(db, profile, token)
    return auth_service.profile_to_out(admin_service.create_profile(db, profile, payload))


@router.patch("/profiles/{profile_id}", response_model=ProfileOut)
def update_profile(
    profile_id: int,
    payload: ProfileUpdateIn,
    db: Session = Depends(get_db),
    profile: Profile = Depends(get_current_profile),
    token: str | None = Depends(extract_token),
) -> ProfileOut:
    _guard(db, profile, token)
    return auth_service.profile_to_out(admin_service.update_profile(db, profile, profile_id, payload))


@router.post("/profiles/{profile_id}/reset-pin")
def reset_pin(
    profile_id: int,
    payload: PinResetIn,
    db: Session = Depends(get_db),
    profile: Profile = Depends(get_current_profile),
    token: str | None = Depends(extract_token),
) -> dict:
    _guard(db, profile, token)
    admin_service.reset_pin(db, profile, profile_id, payload)
    return {"status": "ok"}


@router.get("/stores", response_model=list[StoreSummaryOut])
def stores(
    db: Session = Depends(get_db),
    profile: Profile = Depends(get_current_profile),
    token: str | None = Depends(extract_token),
) -> list[StoreSummaryOut]:
    _guard(db, profile, token)
    from sqlalchemy import select

    from app.models.entities import Store

    rows = list(
        db.scalars(
            select(Store)
            .where(Store.deleted_at.is_(None))
            .order_by(Store.sort_order.asc(), Store.name.asc())
        )
    )
    return [
        StoreSummaryOut(
            id=s.id,
            sync_uuid=s.sync_uuid,
            name=s.name,
            logo_key=getattr(s, "logo_key", None),
            logo_url=_store_logo_url(s),
            sort_order=s.sort_order,
            open_count=0,
            urgent_count=0,
            is_active=s.is_active,
        )
        for s in rows
    ]


@router.post("/stores", response_model=StoreSummaryOut)
def create_store(
    payload: StoreAdminIn,
    db: Session = Depends(get_db),
    profile: Profile = Depends(get_current_profile),
    token: str | None = Depends(extract_token),
) -> StoreSummaryOut:
    _guard(db, profile, token)
    store = admin_service.upsert_store(db, profile, payload)
    return StoreSummaryOut(
        id=store.id,
        sync_uuid=store.sync_uuid,
        name=store.name,
        logo_key=getattr(store, "logo_key", None),
        logo_url=_store_logo_url(store),
        sort_order=store.sort_order,
        open_count=0,
        urgent_count=0,
        is_active=store.is_active,
    )


@router.patch("/stores/{store_id}", response_model=StoreSummaryOut)
def update_store(
    store_id: int,
    payload: StoreAdminIn,
    db: Session = Depends(get_db),
    profile: Profile = Depends(get_current_profile),
    token: str | None = Depends(extract_token),
) -> StoreSummaryOut:
    _guard(db, profile, token)
    store = admin_service.upsert_store(db, profile, payload, store_id)
    return StoreSummaryOut(
        id=store.id,
        sync_uuid=store.sync_uuid,
        name=store.name,
        logo_key=getattr(store, "logo_key", None),
        logo_url=_store_logo_url(store),
        sort_order=store.sort_order,
        open_count=0,
        urgent_count=0,
        is_active=store.is_active,
    )


@router.post("/stores/{store_id}/logo", response_model=StoreSummaryOut)
async def upload_store_logo(
    store_id: int,
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
    profile: Profile = Depends(get_current_profile),
    token: str | None = Depends(extract_token),
) -> StoreSummaryOut:
    _guard(db, profile, token)
    store = admin_service.save_store_logo(db, profile, store_id, file)
    return StoreSummaryOut(
        id=store.id,
        sync_uuid=store.sync_uuid,
        name=store.name,
        logo_key=getattr(store, "logo_key", None),
        logo_url=_store_logo_url(store),
        sort_order=store.sort_order,
        open_count=0,
        urgent_count=0,
        is_active=store.is_active,
    )


@router.post("/stores/{store_id}/delete")
def delete_store(
    store_id: int,
    payload: ConfirmIn = Body(...),
    db: Session = Depends(get_db),
    profile: Profile = Depends(get_current_profile),
    token: str | None = Depends(extract_token),
) -> dict:
    _guard(db, profile, token)
    admin_service.soft_delete_store(db, profile, store_id, payload.confirm)
    return {"status": "ok"}


@router.get("/categories", response_model=list[CategoryOut])
def categories(
    db: Session = Depends(get_db),
    profile: Profile = Depends(get_current_profile),
    token: str | None = Depends(extract_token),
) -> list[CategoryOut]:
    _guard(db, profile, token)
    return [CategoryOut.model_validate(c) for c in admin_service.list_categories(db)]


@router.post("/categories", response_model=CategoryOut)
def create_category(
    payload: CategoryIn,
    db: Session = Depends(get_db),
    profile: Profile = Depends(get_current_profile),
    token: str | None = Depends(extract_token),
) -> CategoryOut:
    _guard(db, profile, token)
    return CategoryOut.model_validate(admin_service.upsert_category(db, profile, payload))


@router.patch("/categories/{category_id}", response_model=CategoryOut)
def update_category(
    category_id: int,
    payload: CategoryIn,
    db: Session = Depends(get_db),
    profile: Profile = Depends(get_current_profile),
    token: str | None = Depends(extract_token),
) -> CategoryOut:
    _guard(db, profile, token)
    return CategoryOut.model_validate(admin_service.upsert_category(db, profile, payload, category_id))


@router.post("/categories/{category_id}/delete")
def delete_category(
    category_id: int,
    payload: ConfirmIn = Body(...),
    db: Session = Depends(get_db),
    profile: Profile = Depends(get_current_profile),
    token: str | None = Depends(extract_token),
) -> dict:
    _guard(db, profile, token)
    admin_service.soft_delete_category(db, profile, category_id, payload.confirm)
    return {"status": "ok"}


@router.get("/products", response_model=list[ProductOut])
def products(
    db: Session = Depends(get_db),
    profile: Profile = Depends(get_current_profile),
    token: str | None = Depends(extract_token),
) -> list[ProductOut]:
    _guard(db, profile, token)
    return [ProductOut.model_validate(p) for p in admin_service.list_products(db)]


@router.post("/products", response_model=ProductOut)
def create_product(
    payload: ProductIn,
    db: Session = Depends(get_db),
    profile: Profile = Depends(get_current_profile),
    token: str | None = Depends(extract_token),
) -> ProductOut:
    _guard(db, profile, token)
    return ProductOut.model_validate(admin_service.upsert_product(db, profile, payload))


@router.patch("/products/{product_id}", response_model=ProductOut)
def update_product(
    product_id: int,
    payload: ProductIn,
    db: Session = Depends(get_db),
    profile: Profile = Depends(get_current_profile),
    token: str | None = Depends(extract_token),
) -> ProductOut:
    _guard(db, profile, token)
    return ProductOut.model_validate(admin_service.upsert_product(db, profile, payload, product_id))


@router.get("/store-alternatives", response_model=list[StoreAltOut])
def alts(
    db: Session = Depends(get_db),
    profile: Profile = Depends(get_current_profile),
    token: str | None = Depends(extract_token),
) -> list[StoreAltOut]:
    _guard(db, profile, token)
    return [StoreAltOut.model_validate(a) for a in admin_service.list_alts(db)]


@router.post("/store-alternatives", response_model=StoreAltOut)
def create_alt(
    payload: StoreAltIn,
    db: Session = Depends(get_db),
    profile: Profile = Depends(get_current_profile),
    token: str | None = Depends(extract_token),
) -> StoreAltOut:
    _guard(db, profile, token)
    return StoreAltOut.model_validate(admin_service.create_alt(db, profile, payload))


@router.get("/trash")
def trash(
    db: Session = Depends(get_db),
    profile: Profile = Depends(get_current_profile),
    token: str | None = Depends(extract_token),
) -> list[dict]:
    _guard(db, profile, token)
    items = admin_service.trash_items(db)
    return [
        {
            "id": i.id,
            "name": i.name,
            "deleted_at": i.deleted_at.isoformat() if i.deleted_at else None,
            "purge_after": i.purge_after.isoformat() if i.purge_after else None,
            "store_id": i.store_id,
        }
        for i in items
    ]


@router.post("/trash/{item_id}/restore")
def restore(
    item_id: int,
    db: Session = Depends(get_db),
    profile: Profile = Depends(get_current_profile),
    token: str | None = Depends(extract_token),
) -> dict:
    _guard(db, profile, token)
    admin_service.restore_item(db, profile, item_id)
    return {"status": "ok"}


@router.post("/trash/{item_id}/purge")
def purge(
    item_id: int,
    payload: ConfirmIn,
    db: Session = Depends(get_db),
    profile: Profile = Depends(get_current_profile),
    token: str | None = Depends(extract_token),
) -> dict:
    _guard(db, profile, token)
    admin_service.purge_item(db, profile, item_id, payload.confirm)
    return {"status": "ok"}


@router.post("/trash/purge-expired")
def purge_expired(
    payload: ConfirmIn,
    db: Session = Depends(get_db),
    profile: Profile = Depends(get_current_profile),
    token: str | None = Depends(extract_token),
) -> dict:
    _guard(db, profile, token)
    count = admin_service.purge_expired_trash(db, profile, payload.confirm)
    return {"purged": count}


@router.get("/audit", response_model=list[AuditOut])
def audit(
    db: Session = Depends(get_db),
    profile: Profile = Depends(get_current_profile),
    token: str | None = Depends(extract_token),
) -> list[AuditOut]:
    _guard(db, profile, token)
    return [AuditOut.model_validate(a) for a in admin_service.list_audit(db)]


@router.post("/catalog/import-seed")
def import_catalog_seed(
    db: Session = Depends(get_db),
    profile: Profile = Depends(get_current_profile),
    token: str | None = Depends(extract_token),
) -> dict:
    """Idempotent mixed seed → catalog (legacy). Prefer /catalog/import-store."""
    _guard(db, profile, token)
    from app.services.catalog.lookup import import_seed_into_cache, import_seed_into_products

    cache = import_seed_into_cache(db)
    products = import_seed_into_products(db)
    return {"cache": cache, "products": products, "total": products.get("total", 0)}


@router.get("/catalog/seed-retailers")
def catalog_seed_retailers(
    db: Session = Depends(get_db),
    profile: Profile = Depends(get_current_profile),
    token: str | None = Depends(extract_token),
) -> list[dict]:
    _guard(db, profile, token)
    from app.services.catalog.lookup import list_seed_retailers

    return list_seed_retailers()


@router.post("/catalog/import-store")
def import_catalog_store(
    payload: CatalogImportStoreIn,
    db: Session = Depends(get_db),
    profile: Profile = Depends(get_current_profile),
    token: str | None = Depends(extract_token),
) -> dict:
    """Optional/advanced seed import. Prefer curated CSV via /catalog/import-csv."""
    _guard(db, profile, token)
    from fastapi import HTTPException

    from app.services.catalog.lookup import import_store_catalog

    retailer = (payload.retailer or payload.store_key or "").strip()
    try:
        return import_store_catalog(db, retailer, enrich_photos=bool(payload.enrich_photos))
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.post("/catalog/import-csv")
async def import_catalog_csv(
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
    profile: Profile = Depends(get_current_profile),
    token: str | None = Depends(extract_token),
) -> dict:
    """Curated CSV import — preferred catalog growth path for the family."""
    _guard(db, profile, token)
    from fastapi import HTTPException

    from app.services.catalog_csv import import_products_csv

    raw = await file.read()
    if not raw:
        raise HTTPException(status_code=400, detail="Leere CSV-Datei.")
    try:
        return import_products_csv(db, raw)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except UnicodeDecodeError as exc:
        raise HTTPException(status_code=400, detail="CSV muss UTF-8 sein.") from exc
