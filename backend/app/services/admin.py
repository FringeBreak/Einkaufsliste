from __future__ import annotations

from datetime import timedelta

from fastapi import HTTPException, status
from sqlalchemy import select, text
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.security import hash_pin, utcnow, verify_pin
from app.models.entities import (
    AuditLog,
    Category,
    Product,
    Profile,
    ProfileRole,
    SessionToken,
    ShoppingItem,
    Store,
    StoreAlternative,
    Unit,
)
from app.schemas.phase2 import (
    CategoryIn,
    GuestRightsIn,
    PinResetIn,
    ProductIn,
    ProfileCreateIn,
    ProfileUpdateIn,
    StoreAdminIn,
    StoreAltIn,
)
from app.services import audit as audit_service
from app.services import auth as auth_service


ADMIN_UNLOCK_HOURS = 2


def _require_admin_profile(profile: Profile) -> None:
    if profile.role != ProfileRole.admin:
        raise HTTPException(status_code=403, detail="Nur Administratoren.")


def admin_pin_set(db: Session) -> bool:
    return bool(auth_service.get_or_create_meta(db).admin_pin_hash)


def set_admin_pin(db: Session, profile: Profile, pin: str, pin_confirm: str) -> None:
    _require_admin_profile(profile)
    if pin != pin_confirm:
        raise HTTPException(status_code=400, detail="PINs stimmen nicht überein.")
    meta = auth_service.get_or_create_meta(db)
    meta.admin_pin_hash = hash_pin(pin)
    audit_service.log_action(
        db, actor=profile, action="admin_pin_set", entity_type="app", entity_id="meta", commit=True
    )


def unlock_admin(db: Session, profile: Profile, token: str | None, pin: str) -> None:
    """Unlock admin area for the logged-in admin profile.

    Accepts the profile's own login PIN, or an optional Admin-Bereich-PIN if set.
    No second user account is involved.
    """
    _require_admin_profile(profile)
    meta = auth_service.get_or_create_meta(db)
    ok = False
    if profile.pin_hash and verify_pin(profile.pin_hash, pin):
        ok = True
    elif meta.admin_pin_hash and verify_pin(meta.admin_pin_hash, pin):
        ok = True
    if not ok:
        raise HTTPException(
            status_code=401,
            detail="PIN falsch. Nutze deinen Anmelde-PIN oder den optionalen Admin-Bereich-PIN.",
        )
    if not token:
        raise HTTPException(status_code=401, detail="Keine Sitzung.")
    row = db.scalar(select(SessionToken).where(SessionToken.token == token, SessionToken.revoked_at.is_(None)))
    if row is None:
        raise HTTPException(status_code=401, detail="Sitzung ungültig.")
    row.admin_unlocked_until = utcnow() + timedelta(hours=ADMIN_UNLOCK_HOURS)
    audit_service.log_action(
        db, actor=profile, action="admin_unlock", entity_type="session", entity_id=row.id, commit=True
    )


def is_admin_unlocked(db: Session, token: str | None) -> bool:
    if not token:
        return False
    row = db.scalar(select(SessionToken).where(SessionToken.token == token, SessionToken.revoked_at.is_(None)))
    if row is None or row.admin_unlocked_until is None:
        return False
    until = row.admin_unlocked_until
    if until.tzinfo is None:
        from datetime import timezone

        until = until.replace(tzinfo=timezone.utc)
    return until > utcnow()


def require_admin_unlocked(db: Session, profile: Profile, token: str | None) -> None:
    _require_admin_profile(profile)
    if not is_admin_unlocked(db, token):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Admin-Bereich gesperrt. Bitte Admin-PIN eingeben.",
        )


def system_status(db: Session, token: str | None) -> dict:
    from sqlalchemy import func, select

    from app.core.config import get_settings
    from app.models.entities import PushSubscription

    meta = auth_service.get_or_create_meta(db)
    db_ok = "ok"
    try:
        db.execute(text("SELECT 1"))
    except Exception:
        db_ok = "error"
    settings = get_settings()
    push_count = db.scalar(select(func.count()).select_from(PushSubscription)) or 0
    return {
        "admin_unlocked": is_admin_unlocked(db, token),
        "admin_pin_set": bool(meta.admin_pin_hash),
        "trash_retention_days": meta.trash_retention_days,
        "guest_can_add": meta.guest_can_add,
        "guest_can_shop": meta.guest_can_shop,
        "guest_can_see_prices": meta.guest_can_see_prices,
        "app_version": meta.app_version or "1.0.0",
        "database": db_ok,
        "push_configured": settings.push_configured,
        "push_subscriptions": int(push_count),
        "last_push_at": meta.last_push_at,
        "last_backup_at": meta.last_backup_at,
        "backup_retention_days": getattr(meta, "backup_retention_days", None)
        or settings.backup_retention_days,
    }


def update_guest_rights(db: Session, profile: Profile, data: GuestRightsIn) -> None:
    meta = auth_service.get_or_create_meta(db)
    meta.guest_can_add = data.guest_can_add
    meta.guest_can_shop = data.guest_can_shop
    meta.guest_can_see_prices = data.guest_can_see_prices
    audit_service.log_action(
        db,
        actor=profile,
        action="guest_rights_update",
        entity_type="app",
        detail=str(data.model_dump()),
        commit=True,
    )


def list_profiles_admin(db: Session) -> list[Profile]:
    return list(db.scalars(select(Profile).order_by(Profile.id.asc())))


def create_profile(db: Session, actor: Profile, data: ProfileCreateIn) -> Profile:
    if data.role == ProfileRole.guest:
        raise HTTPException(status_code=400, detail="Gast-Profil existiert bereits als Systemprofil.")
    if data.role != ProfileRole.guest and not data.pin:
        raise HTTPException(status_code=400, detail="PIN erforderlich.")
    p = Profile(
        name=data.name.strip(),
        role=data.role,
        pin_hash=hash_pin(data.pin) if data.pin else None,
        is_active=True,
    )
    db.add(p)
    audit_service.log_action(
        db, actor=actor, action="profile_create", entity_type="profile", detail=data.name, commit=True
    )
    db.refresh(p)
    return p


def update_profile(db: Session, actor: Profile, profile_id: int, data: ProfileUpdateIn) -> Profile:
    p = db.get(Profile, profile_id)
    if p is None:
        raise HTTPException(status_code=404, detail="Profil nicht gefunden.")
    payload = data.model_dump(exclude_unset=True)
    if "role" in payload and p.role == ProfileRole.guest:
        raise HTTPException(status_code=400, detail="Gast-Rolle nicht änderbar.")
    for k, v in payload.items():
        if k == "name" and isinstance(v, str):
            v = v.strip()
        setattr(p, k, v)
    p.version += 1
    audit_service.log_action(
        db, actor=actor, action="profile_update", entity_type="profile", entity_id=p.id, commit=True
    )
    db.refresh(p)
    return p


def reset_pin(db: Session, actor: Profile, profile_id: int, data: PinResetIn) -> None:
    p = db.get(Profile, profile_id)
    if p is None:
        raise HTTPException(status_code=404, detail="Profil nicht gefunden.")
    if p.role == ProfileRole.guest:
        raise HTTPException(status_code=400, detail="Gast hat keinen PIN.")
    p.pin_hash = hash_pin(data.pin)
    p.failed_attempts = 0
    p.locked_until = None
    p.version += 1
    audit_service.log_action(
        db, actor=actor, action="pin_reset", entity_type="profile", entity_id=p.id, commit=True
    )


def upsert_store(db: Session, actor: Profile, data: StoreAdminIn, store_id: int | None = None) -> Store:
    if store_id:
        store = db.get(Store, store_id)
        if store is None:
            raise HTTPException(status_code=404, detail="Geschäft nicht gefunden.")
        store.name = data.name.strip()
        store.sort_order = data.sort_order
        store.is_active = data.is_active
        if data.logo_key is not None:
            store.logo_key = data.logo_key.strip() or None
        store.version += 1
        action = "store_update"
    else:
        store = Store(
            name=data.name.strip(),
            sort_order=data.sort_order,
            is_active=data.is_active,
            logo_key=(data.logo_key.strip() if data.logo_key else None),
        )
        db.add(store)
        action = "store_create"
    audit_service.log_action(
        db, actor=actor, action=action, entity_type="store", detail=data.name, commit=True
    )
    db.refresh(store)
    return store


def save_store_logo(db: Session, actor: Profile, store_id: int, upload) -> Store:
    """Persist uploaded PNG/JPG/SVG/WebP under MEDIA_ROOT/stores/."""
    import uuid
    from pathlib import Path

    from app.core.config import get_settings

    if upload is None:
        raise HTTPException(status_code=400, detail="Datei erforderlich.")
    store = db.get(Store, store_id)
    if store is None or store.deleted_at is not None:
        raise HTTPException(status_code=404, detail="Geschäft nicht gefunden.")
    raw = getattr(upload, "file", None)
    content = raw.read() if raw is not None else None
    if content is None and hasattr(upload, "read"):
        content = upload.read()
    if not content:
        raise HTTPException(status_code=400, detail="Leere Bilddatei.")
    if len(content) > 3_000_000:
        raise HTTPException(status_code=400, detail="Logo zu groß (max. 3 MB).")
    content_type = (getattr(upload, "content_type", None) or "image/png").split(";")[0].strip().lower()
    # SVG rejected: can embed scripts when served as image/svg+xml (stored XSS).
    ext = {
        "image/png": ".png",
        "image/jpeg": ".jpg",
        "image/jpg": ".jpg",
        "image/webp": ".webp",
        "image/gif": ".gif",
    }.get(content_type)
    filename = getattr(upload, "filename", None) or ""
    if ext is None and filename:
        lower = filename.lower()
        for candidate in (".png", ".jpg", ".jpeg", ".webp", ".gif"):
            if lower.endswith(candidate):
                ext = ".jpg" if candidate == ".jpeg" else candidate
                break
    if ext is None:
        raise HTTPException(status_code=400, detail="Nur PNG, JPG, WebP oder GIF (kein SVG).")
    root = Path(get_settings().media_root)
    rel = f"stores/{store_id}_{uuid.uuid4().hex[:8]}{ext}"
    dest = root / rel
    dest.parent.mkdir(parents=True, exist_ok=True)
    dest.write_bytes(content)
    store.logo_path = rel
    store.version += 1
    audit_service.log_action(
        db,
        actor=actor,
        action="store_logo_upload",
        entity_type="store",
        entity_id=store_id,
        detail=rel,
        commit=True,
    )
    db.refresh(store)
    return store


def soft_delete_store(db: Session, actor: Profile, store_id: int, confirm: bool) -> None:
    if not confirm:
        raise HTTPException(status_code=400, detail="Bestätigung erforderlich.")
    store = db.get(Store, store_id)
    if store is None:
        raise HTTPException(status_code=404, detail="Geschäft nicht gefunden.")
    store.deleted_at = utcnow()
    store.is_active = False
    store.version += 1
    audit_service.log_action(
        db, actor=actor, action="store_delete", entity_type="store", entity_id=store_id, commit=True
    )


def list_categories(db: Session, include_deleted: bool = False) -> list[Category]:
    q = select(Category).order_by(Category.sort_order.asc(), Category.name.asc())
    if not include_deleted:
        q = q.where(Category.deleted_at.is_(None))
    return list(db.scalars(q))


def upsert_category(db: Session, actor: Profile, data: CategoryIn, category_id: int | None = None) -> Category:
    if category_id:
        cat = db.get(Category, category_id)
        if cat is None:
            raise HTTPException(status_code=404, detail="Kategorie nicht gefunden.")
        cat.name = data.name.strip()
        cat.sort_order = data.sort_order
        cat.is_active = data.is_active
        cat.version += 1
        action = "category_update"
    else:
        cat = Category(name=data.name.strip(), sort_order=data.sort_order, is_active=data.is_active)
        db.add(cat)
        action = "category_create"
    audit_service.log_action(
        db, actor=actor, action=action, entity_type="category", detail=data.name, commit=True
    )
    db.refresh(cat)
    return cat


def soft_delete_category(db: Session, actor: Profile, category_id: int, confirm: bool) -> None:
    if not confirm:
        raise HTTPException(status_code=400, detail="Bestätigung erforderlich.")
    cat = db.get(Category, category_id)
    if cat is None:
        raise HTTPException(status_code=404, detail="Kategorie nicht gefunden.")
    cat.deleted_at = utcnow()
    cat.is_active = False
    cat.version += 1
    audit_service.log_action(
        db, actor=actor, action="category_delete", entity_type="category", entity_id=category_id, commit=True
    )


def list_products(db: Session) -> list[Product]:
    return list(
        db.scalars(
            select(Product).where(Product.deleted_at.is_(None)).order_by(Product.name.asc())
        )
    )


def upsert_product(db: Session, actor: Profile, data: ProductIn, product_id: int | None = None) -> Product:
    from app.services import products as products_service

    return products_service.create_or_update_with_barcode(db, actor, data, product_id=product_id)


def list_alts(db: Session) -> list[StoreAlternative]:
    return list(
        db.scalars(
            select(StoreAlternative)
            .where(StoreAlternative.deleted_at.is_(None))
            .order_by(StoreAlternative.priority.asc())
        )
    )


def create_alt(db: Session, actor: Profile, data: StoreAltIn) -> StoreAlternative:
    if not data.product_id and not data.item_name:
        raise HTTPException(status_code=400, detail="Produkt oder Artikelname erforderlich.")
    alt = StoreAlternative(**data.model_dump())
    db.add(alt)
    audit_service.log_action(
        db, actor=actor, action="store_alt_create", entity_type="store_alternative", commit=True
    )
    db.refresh(alt)
    return alt


def trash_items(db: Session) -> list[ShoppingItem]:
    meta = auth_service.get_or_create_meta(db)
    cutoff = utcnow() - timedelta(days=meta.trash_retention_days)
    return list(
        db.scalars(
            select(ShoppingItem)
            .where(ShoppingItem.deleted_at.is_not(None), ShoppingItem.deleted_at >= cutoff)
            .order_by(ShoppingItem.deleted_at.desc())
        )
    )


def restore_item(db: Session, actor: Profile, item_id: int) -> ShoppingItem:
    item = db.get(ShoppingItem, item_id)
    if item is None or item.deleted_at is None:
        raise HTTPException(status_code=404, detail="Papierkorb-Eintrag nicht gefunden.")
    item.deleted_at = None
    item.purge_after = None
    item.version += 1
    audit_service.log_action(
        db, actor=actor, action="item_restore", entity_type="item", entity_id=item_id, commit=True
    )
    db.refresh(item)
    return item


def purge_item(db: Session, actor: Profile, item_id: int, confirm: bool) -> None:
    if not confirm:
        raise HTTPException(status_code=400, detail="Bestätigung erforderlich.")
    item = db.get(ShoppingItem, item_id)
    if item is None:
        raise HTTPException(status_code=404, detail="Eintrag nicht gefunden.")
    audit_service.log_action(
        db,
        actor=actor,
        action="item_purge",
        entity_type="item",
        entity_id=item_id,
        detail=item.name,
    )
    db.delete(item)
    db.commit()


def purge_expired_trash(db: Session, actor: Profile, confirm: bool) -> int:
    if not confirm:
        raise HTTPException(status_code=400, detail="Bestätigung erforderlich.")
    meta = auth_service.get_or_create_meta(db)
    cutoff = utcnow() - timedelta(days=meta.trash_retention_days)
    rows = list(
        db.scalars(select(ShoppingItem).where(ShoppingItem.deleted_at.is_not(None), ShoppingItem.deleted_at < cutoff))
    )
    for item in rows:
        db.delete(item)
    audit_service.log_action(
        db,
        actor=actor,
        action="trash_purge_expired",
        entity_type="item",
        detail=f"{len(rows)} gelöscht",
        commit=True,
    )
    return len(rows)


def list_audit(db: Session, limit: int = 100) -> list[AuditLog]:
    return list(db.scalars(select(AuditLog).order_by(AuditLog.id.desc()).limit(limit)))


def seed_default_categories(db: Session) -> None:
    defaults = [
        ("Obst & Gemüse", 10),
        ("Milchprodukte", 20),
        ("Brot & Backwaren", 30),
        ("Fleisch & Wurst", 40),
        ("Getränke", 50),
        ("Tiefkühl", 60),
        ("Haushalt", 70),
        ("Drogerie", 80),
        ("Sonstiges", 90),
    ]
    existing = {c.name for c in db.scalars(select(Category)).all()}
    for name, order in defaults:
        if name not in existing:
            db.add(Category(name=name, sort_order=order, is_active=True))
    db.commit()
