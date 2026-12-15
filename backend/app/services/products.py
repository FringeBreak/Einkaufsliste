from __future__ import annotations

import uuid
from pathlib import Path

import httpx
from fastapi import HTTPException, UploadFile
from sqlalchemy import select
from sqlalchemy.orm import Session, joinedload

from app.core.config import get_settings
from app.models.entities import Product, Profile, Unit
from app.schemas.phase2 import BarcodeLookupOut, CatalogSuggestionOut, ProductIn, ProductOut
from app.services import audit as audit_service
from app.services.catalog.lookup import lookup_external


def normalize_barcode(raw: str | None) -> str | None:
    if raw is None:
        return None
    code = "".join(ch for ch in raw.strip() if ch.isalnum() or ch == "-")
    return code or None


def _public_image_url(p: Product) -> str | None:
    if p.image_path:
        return f"/api/media/{p.image_path.lstrip('/')}"
    return p.image_url


def product_to_out(p: Product) -> ProductOut:
    return ProductOut(
        id=p.id,
        sync_uuid=p.sync_uuid,
        name=p.name,
        default_unit=p.default_unit,
        category_id=p.category_id,
        preferred_store_id=p.preferred_store_id,
        barcode=p.barcode,
        notes=p.notes,
        image_url=_public_image_url(p),
        source=p.source,
        source_ref=p.source_ref,
        is_active=p.is_active,
        category_name=p.category.name if getattr(p, "category", None) else None,
        preferred_store_name=p.preferred_store.name if getattr(p, "preferred_store", None) else None,
    )


def _product_query():
    return select(Product).options(
        joinedload(Product.category),
        joinedload(Product.preferred_store),
    )


def list_active_products(
    db: Session,
    *,
    store_id: int | None = None,
    category_id: int | None = None,
    q: str | None = None,
    limit: int = 80,
) -> list[Product]:
    query = _product_query().where(Product.deleted_at.is_(None), Product.is_active.is_(True))
    if store_id is not None:
        query = query.where(Product.preferred_store_id == store_id)
    if category_id is not None:
        query = query.where(Product.category_id == category_id)
    if q and q.strip():
        like = f"%{q.strip()}%"
        query = query.where(Product.name.ilike(like))
    query = query.order_by(Product.name.asc()).limit(max(1, min(limit, 200)))
    return list(db.scalars(query).unique())


def _unit_from_str(raw: str | None) -> Unit:
    try:
        return Unit(raw) if raw else Unit.stueck
    except ValueError:
        return Unit.stueck


def lookup_barcode(db: Session, barcode: str) -> BarcodeLookupOut:
    code = normalize_barcode(barcode)
    if not code:
        raise HTTPException(status_code=400, detail="Barcode ungültig.")
    product = db.scalar(
        _product_query().where(
            Product.barcode == code,
            Product.deleted_at.is_(None),
        )
    )
    if product is not None:
        return BarcodeLookupOut(found=True, barcode=code, product=product_to_out(product), suggestion=None)

    hit = lookup_external(db, code)
    suggestion = None
    if hit is not None:
        suggestion = CatalogSuggestionOut(
            name=hit.name,
            barcode=code,
            image_url=hit.image_url,
            brand=hit.brand,
            source=hit.source,
            source_ref=hit.source_ref,
            default_unit=_unit_from_str(hit.default_unit),
        )
    return BarcodeLookupOut(found=False, barcode=code, product=None, suggestion=suggestion)


def ensure_barcode_unique(db: Session, barcode: str | None, exclude_id: int | None = None) -> str | None:
    code = normalize_barcode(barcode)
    if not code:
        return None
    q = select(Product).where(Product.barcode == code, Product.deleted_at.is_(None))
    if exclude_id is not None:
        q = q.where(Product.id != exclude_id)
    existing = db.scalar(q)
    if existing is not None:
        raise HTTPException(
            status_code=409,
            detail=f"Barcode bereits vergeben an „{existing.name}“.",
        )
    return code


def get_product(db: Session, product_id: int) -> Product:
    product = db.scalar(_product_query().where(Product.id == product_id, Product.deleted_at.is_(None)))
    if product is None:
        raise HTTPException(status_code=404, detail="Produkt nicht gefunden.")
    return product


def create_or_update_with_barcode(
    db: Session,
    actor: Profile,
    data: ProductIn,
    product_id: int | None = None,
) -> Product:
    code = ensure_barcode_unique(db, data.barcode, exclude_id=product_id)
    payload = data.model_dump()
    payload["barcode"] = code
    payload["name"] = data.name.strip()

    if product_id:
        p = db.get(Product, product_id)
        if p is None or p.deleted_at is not None:
            raise HTTPException(status_code=404, detail="Produkt nicht gefunden.")
        for k, v in payload.items():
            setattr(p, k, v)
        p.version += 1
        action = "product_update"
    else:
        p = Product(**payload)
        db.add(p)
        action = "product_create"

    audit_service.log_action(
        db, actor=actor, action=action, entity_type="product", detail=payload["name"], commit=True
    )
    db.refresh(p)

    if p.image_url and not p.image_path and p.image_url.startswith("http"):
        try:
            _cache_remote_image(db, p)
        except Exception:
            pass

    return db.scalar(_product_query().where(Product.id == p.id))  # type: ignore[return-value]


def link_barcode(
    db: Session, actor: Profile, product_id: int, barcode: str
) -> Product:
    code = ensure_barcode_unique(db, barcode, exclude_id=product_id)
    if not code:
        raise HTTPException(status_code=400, detail="Barcode ungültig.")
    p = db.get(Product, product_id)
    if p is None or p.deleted_at is not None:
        raise HTTPException(status_code=404, detail="Produkt nicht gefunden.")
    p.barcode = code
    p.version += 1
    audit_service.log_action(
        db,
        actor=actor,
        action="product_barcode_link",
        entity_type="product",
        entity_id=product_id,
        detail=code,
        commit=True,
    )
    db.refresh(p)
    return db.scalar(_product_query().where(Product.id == p.id))  # type: ignore[return-value]


def _media_root() -> Path:
    root = Path(get_settings().media_root)
    root.mkdir(parents=True, exist_ok=True)
    return root


def _cache_remote_image(db: Session, product: Product) -> None:
    if not product.image_url:
        return
    from app.core.safe_url import is_safe_public_http_url

    # Only mirror absolute remote URLs; local /api/media paths stay as-is.
    if product.image_url.startswith("/"):
        return
    if not is_safe_public_http_url(product.image_url):
        return
    settings = get_settings()
    with httpx.Client(timeout=settings.catalog_http_timeout, follow_redirects=True) as client:
        resp = client.get(
            product.image_url,
            headers={"User-Agent": settings.off_user_agent},
        )
        if resp.status_code >= 400:
            return
        # Re-check final URL after redirects (SSRF via redirect)
        if not is_safe_public_http_url(str(resp.url)):
            return
        content_type = resp.headers.get("content-type", "image/jpeg").split(";")[0].strip()
        ext = {
            "image/png": ".png",
            "image/webp": ".webp",
            "image/gif": ".gif",
            "image/jpeg": ".jpg",
            "image/jpg": ".jpg",
        }.get(content_type)
        if ext is None:
            return
        if len(resp.content) > 5_000_000:
            return
        rel = f"products/{product.id}_{uuid.uuid4().hex[:8]}{ext}"
        dest = _media_root() / rel
        dest.parent.mkdir(parents=True, exist_ok=True)
        dest.write_bytes(resp.content)
        product.image_path = rel
        product.version += 1
        db.commit()
        db.refresh(product)


def save_product_image(
    db: Session,
    actor: Profile,
    product_id: int,
    upload: UploadFile,
) -> Product:
    p = db.get(Product, product_id)
    if p is None or p.deleted_at is not None:
        raise HTTPException(status_code=404, detail="Produkt nicht gefunden.")
    content = upload.file.read()
    if not content:
        raise HTTPException(status_code=400, detail="Leere Bilddatei.")
    if len(content) > 5_000_000:
        raise HTTPException(status_code=400, detail="Bild zu groß (max. 5 MB).")
    content_type = (upload.content_type or "image/jpeg").split(";")[0].strip()
    ext = {
        "image/png": ".png",
        "image/webp": ".webp",
        "image/gif": ".gif",
        "image/jpeg": ".jpg",
        "image/jpg": ".jpg",
    }.get(content_type, ".jpg")
    rel = f"products/{product_id}_{uuid.uuid4().hex[:8]}{ext}"
    dest = _media_root() / rel
    dest.parent.mkdir(parents=True, exist_ok=True)
    dest.write_bytes(content)
    p.image_path = rel
    p.image_url = f"/api/media/{rel}"
    p.version += 1
    audit_service.log_action(
        db,
        actor=actor,
        action="product_image_upload",
        entity_type="product",
        entity_id=product_id,
        detail=rel,
        commit=True,
    )
    db.refresh(p)
    return db.scalar(_product_query().where(Product.id == p.id))  # type: ignore[return-value]
