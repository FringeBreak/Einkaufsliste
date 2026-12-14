"""Barcode lookup pipeline: seed/retailer → optional live retailer → Open Food Facts."""

from __future__ import annotations

import json
import logging
import re
from dataclasses import dataclass
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Optional

import httpx
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.models.entities import CatalogCache

logger = logging.getLogger(__name__)

SEED_PATH = Path(__file__).resolve().parents[3] / "data" / "catalog_seed.json"


@dataclass
class CatalogHit:
    name: str
    barcode: str
    image_url: Optional[str] = None
    brand: Optional[str] = None
    source: str = "retailer"
    source_ref: Optional[str] = None
    default_unit: str = "stueck"


def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


def _load_seed() -> list[dict[str, Any]]:
    if not SEED_PATH.exists():
        return []
    try:
        data = json.loads(SEED_PATH.read_text(encoding="utf-8"))
        return list(data.get("products") or [])
    except Exception:
        logger.exception("catalog seed unreadable")
        return []


def seed_lookup(barcode: str) -> Optional[CatalogHit]:
    code = barcode.strip()
    for row in _load_seed():
        if str(row.get("barcode", "")).strip() == code:
            return CatalogHit(
                name=str(row.get("name") or "").strip() or code,
                barcode=code,
                image_url=row.get("image_url"),
                brand=row.get("brand"),
                source=str(row.get("source") or "retailer"),
                source_ref=row.get("source_ref") or row.get("retailer"),
                default_unit=str(row.get("default_unit") or "stueck"),
            )
    return None


def cache_get(db: Session, barcode: str) -> Optional[CatalogHit]:
    row = db.get(CatalogCache, barcode)
    if row is None:
        return None
    return CatalogHit(
        name=row.name,
        barcode=row.barcode,
        image_url=row.image_url,
        brand=row.brand,
        source=row.source,
        source_ref=row.source_ref,
        default_unit=row.default_unit or "stueck",
    )


def cache_put(db: Session, hit: CatalogHit, raw: Optional[dict] = None) -> CatalogHit:
    existing = db.get(CatalogCache, hit.barcode)
    payload = {
        "name": hit.name[:200],
        "brand": (hit.brand or None),
        "image_url": hit.image_url,
        "source": hit.source,
        "source_ref": hit.source_ref,
        "default_unit": hit.default_unit or "stueck",
        "raw_json": json.dumps(raw) if raw else None,
        "updated_at": _utcnow(),
    }
    if existing is None:
        db.add(
            CatalogCache(
                barcode=hit.barcode,
                fetched_at=_utcnow(),
                **payload,
            )
        )
    else:
        for k, v in payload.items():
            setattr(existing, k, v)
    db.commit()
    return hit


def _headers() -> dict[str, str]:
    settings = get_settings()
    return {
        "User-Agent": settings.off_user_agent,
        "Accept": "application/json,text/html;q=0.8,*/*;q=0.5",
    }


# Shop/page chrome — never treat as a product name (e.g. EAN 4069365382097).
_CHROME_TITLE_RE = re.compile(
    r"(?i)("
    r"gutes\s+f[uü]r\s+alle|"
    r"aldi\s*s[uü]d|"
    r"edeka|"
    r"penny|"
    r"lidl|"
    r"rewe|"
    r"\bsuche\b|"
    r"startseite|"
    r"online[- ]?shop|"
    r"willkommen|"
    r" entdecken |"
    r"\bshop\b"
    r")"
)


def is_retailer_chrome_title(title: str) -> bool:
    """True when title looks like retailer page chrome, not a product name."""
    t = re.sub(r"\s+", " ", (title or "")).strip()
    if len(t) < 2:
        return True
    low = t.lower()
    # Classic Aldi Süd homepage / search og:title
    if "gutes für alle" in low or "gutes fuer alle" in low:
        return True
    if low in {"aldi", "aldi süd", "aldi sued", "aldi-süd", "aldi-sued"}:
        return True
    # Title that is mostly shop branding (shop name + separator, no product words)
    if _CHROME_TITLE_RE.search(t) and (
        " – " in t or " - " in t or " | " in t or len(t.split()) <= 4
    ):
        # Allow "Milka Alpenmilch – ALDI Süd" style only if a non-chrome token exists first
        first = re.split(r"\s*[–|\-]\s*", t, maxsplit=1)[0].strip()
        if not first or _CHROME_TITLE_RE.search(first):
            return True
        if first.lower() in {"aldi", "aldi süd", "aldi sued", "edeka", "penny", "dm", "rossmann"}:
            return True
    if "aldi" in low and "suche" in low:
        return True
    return False


def retailer_live_lookup(barcode: str) -> Optional[CatalogHit]:
    """Best-effort Aldi Süd product page scrape. Soft-fail on HTML changes / blocks."""
    settings = get_settings()
    if not settings.retailer_lookup_enabled:
        return None
    # Aldi Süd search — fragile; timeout and ignore failures.
    url = f"https://www.aldi-sued.de/de/search.html?query={barcode}"
    try:
        with httpx.Client(timeout=settings.catalog_http_timeout, follow_redirects=True) as client:
            resp = client.get(url, headers=_headers())
            if resp.status_code >= 400:
                return None
            html = resp.text
    except Exception:
        logger.debug("retailer live lookup failed for %s", barcode, exc_info=True)
        return None

    # Prefer Open Graph tags when present
    title_m = re.search(
        r'<meta[^>]+property=["\']og:title["\'][^>]+content=["\']([^"\']+)["\']',
        html,
        re.I,
    ) or re.search(
        r'<meta[^>]+content=["\']([^"\']+)["\'][^>]+property=["\']og:title["\']',
        html,
        re.I,
    )
    image_m = re.search(
        r'<meta[^>]+property=["\']og:image["\'][^>]+content=["\']([^"\']+)["\']',
        html,
        re.I,
    ) or re.search(
        r'<meta[^>]+content=["\']([^"\']+)["\'][^>]+property=["\']og:image["\']',
        html,
        re.I,
    )
    if not title_m:
        return None
    title = re.sub(r"\s+", " ", title_m.group(1)).strip()
    if not title or is_retailer_chrome_title(title):
        return None
    return CatalogHit(
        name=title[:200],
        barcode=barcode,
        image_url=image_m.group(1) if image_m else None,
        source="retailer",
        source_ref="aldi-sued-live",
        default_unit="stueck",
    )


def openfoodfacts_lookup(barcode: str) -> Optional[CatalogHit]:
    settings = get_settings()
    if not settings.off_lookup_enabled:
        return None
    url = f"https://world.openfoodfacts.org/api/v2/product/{barcode}.json"
    try:
        with httpx.Client(timeout=settings.catalog_http_timeout, follow_redirects=True) as client:
            resp = client.get(url, headers=_headers())
            if resp.status_code >= 400:
                return None
            data = resp.json()
    except Exception:
        logger.debug("OFF lookup failed for %s", barcode, exc_info=True)
        return None

    if str(data.get("status")) not in {"1", "1.0"} and data.get("status") != 1:
        # API v2 uses product + status
        if not data.get("product"):
            return None
    product = data.get("product") or {}
    name = (
        product.get("product_name_de")
        or product.get("product_name")
        or product.get("generic_name_de")
        or product.get("generic_name")
        or ""
    ).strip()
    if not name:
        return None
    image = (
        product.get("image_front_small_url")
        or product.get("image_front_url")
        or product.get("image_url")
        or product.get("image_small_url")
    )
    brand = product.get("brands")
    if isinstance(brand, str):
        brand = brand.split(",")[0].strip() or None
    return CatalogHit(
        name=name[:200],
        barcode=barcode,
        image_url=image,
        brand=brand if isinstance(brand, str) else None,
        source="openfoodfacts",
        source_ref="openfoodfacts",
        default_unit="stueck",
    )


def _merge_prefer_off(retailer_or_seed: Optional[CatalogHit], off: Optional[CatalogHit]) -> Optional[CatalogHit]:
    """Prefer OFF product title/image over retailer page chrome; keep seed product names."""
    if retailer_or_seed is None and off is None:
        return None
    if off is None:
        if retailer_or_seed and is_retailer_chrome_title(retailer_or_seed.name):
            return None
        return retailer_or_seed
    if retailer_or_seed is None:
        return off

    # Trusted local seed: keep name, fill missing image from OFF
    if retailer_or_seed.source_ref and "live" not in str(retailer_or_seed.source_ref):
        if retailer_or_seed.source == "retailer" and not is_retailer_chrome_title(retailer_or_seed.name):
            if not retailer_or_seed.image_url and off.image_url:
                retailer_or_seed.image_url = off.image_url
            return retailer_or_seed

    # Live retailer chrome / weak title → OFF wins for name + image
    if is_retailer_chrome_title(retailer_or_seed.name):
        return off

    # Real retailer product title: keep name, prefer OFF image when missing
    if not retailer_or_seed.image_url and off.image_url:
        retailer_or_seed.image_url = off.image_url
    return retailer_or_seed


def lookup_external(db: Session, barcode: str) -> Optional[CatalogHit]:
    """Seed/retailer first, OFF fills gaps; never cache retailer chrome titles."""
    code = barcode.strip()
    if not code:
        return None

    cached = cache_get(db, code)
    if cached is not None:
        if is_retailer_chrome_title(cached.name):
            # Stale chrome cache — re-resolve
            pass
        else:
            return cached

    seed = seed_lookup(code)
    retailer = None if seed is not None else retailer_live_lookup(code)
    # Always consult OFF when seed/retailer missing image or looks like chrome / absent
    need_off = (
        seed is None
        and (retailer is None or is_retailer_chrome_title(retailer.name) or not retailer.image_url)
    ) or (seed is not None and not seed.image_url)
    off = openfoodfacts_lookup(code) if need_off else None
    # If we skipped OFF but only have chrome, force OFF
    if off is None and retailer is not None and is_retailer_chrome_title(retailer.name):
        off = openfoodfacts_lookup(code)

    hit = _merge_prefer_off(seed or retailer, off)
    if hit is None:
        return None
    return cache_put(db, hit)


RETAILER_TO_STORE = {
    "aldi-sued": "Aldi Süd",
    "edeka": "Edeka",
    "penny": "Penny",
    "dm": "dm",
    "rossmann": "Rossmann",
    "getraenkemarkt": "Getränkemarkt",
    "toom": "Toom",
    "apotheke": "Apotheke",
    "baecker": "Bäcker",
}

STORE_TO_RETAILER = {v: k for k, v in RETAILER_TO_STORE.items()}


def list_seed_retailers() -> list[dict[str, str]]:
    """Retailer keys present in the seed file with German store labels."""
    counts: dict[str, int] = {}
    for row in _load_seed():
        key = str(row.get("retailer") or "").strip()
        if not key:
            continue
        counts[key] = counts.get(key, 0) + 1
    return [
        {
            "retailer": k,
            "store_name": RETAILER_TO_STORE.get(k, k),
            "count": str(counts[k]),
        }
        for k in sorted(counts)
    ]


def _seed_rows_for_retailer(retailer: Optional[str] = None) -> list[dict[str, Any]]:
    rows = _load_seed()
    if not retailer:
        return rows
    key = retailer.strip().lower()
    return [r for r in rows if str(r.get("retailer") or "").strip().lower() == key]


def import_seed_into_cache(
    db: Session,
    retailer: Optional[str] = None,
    *,
    enrich_photos: bool = False,
) -> dict[str, int]:
    """Idempotent: upsert seed rows into catalog_cache. Optional OFF photo enrich."""
    created = 0
    updated = 0
    photos = 0
    for row in _seed_rows_for_retailer(retailer):
        code = str(row.get("barcode") or "").strip()
        name = str(row.get("name") or "").strip()
        if not code or not name:
            continue
        image_url = row.get("image_url")
        brand = row.get("brand")
        if enrich_photos and not image_url:
            off = openfoodfacts_lookup(code)
            if off:
                if off.image_url:
                    image_url = off.image_url
                    photos += 1
                if off.brand and not brand:
                    brand = off.brand
                # Prefer OFF product title when seed somehow has chrome (should not)
                if is_retailer_chrome_title(name) and off.name:
                    name = off.name
        hit = CatalogHit(
            name=name,
            barcode=code,
            image_url=image_url,
            brand=brand,
            source=str(row.get("source") or "retailer"),
            source_ref=row.get("source_ref") or row.get("retailer"),
            default_unit=str(row.get("default_unit") or "stueck"),
        )
        existing = db.get(CatalogCache, code)
        cache_put(db, hit, raw=row)
        if existing is None:
            created += 1
        else:
            updated += 1
    return {
        "created": created,
        "updated": updated,
        "total": created + updated,
        "photos_enriched": photos,
    }


def import_seed_into_products(
    db: Session,
    retailer: Optional[str] = None,
    *,
    enrich_photos: bool = False,
) -> dict[str, int]:
    """Idempotent: create Product rows from seed for store+category suggestions."""
    from app.models.entities import Category, Product, Store, Unit

    stores = {s.name: s for s in db.scalars(select(Store).where(Store.deleted_at.is_(None))).all()}
    cats = {c.name: c for c in db.scalars(select(Category).where(Category.deleted_at.is_(None))).all()}
    created = 0
    updated = 0
    photos = 0
    for row in _seed_rows_for_retailer(retailer):
        code = str(row.get("barcode") or "").strip()
        name = str(row.get("name") or "").strip()
        if not code or not name:
            continue
        retailer_key = str(row.get("retailer") or row.get("source_ref") or "").strip()
        store_name = RETAILER_TO_STORE.get(retailer_key)
        store = stores.get(store_name) if store_name else None
        cat_name = str(row.get("category") or "Sonstiges").strip()
        category = cats.get(cat_name) or cats.get("Sonstiges")
        try:
            unit = Unit(str(row.get("default_unit") or "stueck"))
        except ValueError:
            unit = Unit.stueck

        image_url = row.get("image_url")
        if enrich_photos and not image_url:
            off = openfoodfacts_lookup(code)
            if off and off.image_url:
                image_url = off.image_url
                photos += 1
            if off and is_retailer_chrome_title(name) and off.name:
                name = off.name

        existing = db.scalar(
            select(Product).where(Product.barcode == code, Product.deleted_at.is_(None))
        )
        if existing is None:
            db.add(
                Product(
                    name=name[:200],
                    default_unit=unit,
                    barcode=code,
                    preferred_store_id=store.id if store else None,
                    category_id=category.id if category else None,
                    image_url=image_url,
                    source=str(row.get("source") or "retailer"),
                    source_ref=retailer_key or None,
                    notes=row.get("notes"),
                    is_active=True,
                )
            )
            created += 1
        else:
            changed = False
            if not existing.preferred_store_id and store:
                existing.preferred_store_id = store.id
                changed = True
            if not existing.category_id and category:
                existing.category_id = category.id
                changed = True
            if not existing.source:
                existing.source = str(row.get("source") or "retailer")
                changed = True
            if image_url and not existing.image_url:
                existing.image_url = image_url
                changed = True
            if changed:
                existing.version += 1
                updated += 1
    db.commit()
    return {
        "created": created,
        "updated": updated,
        "total": created + updated,
        "photos_enriched": photos,
    }


def resolve_retailer_key(retailer: str) -> str:
    """Map retailer slug or German store name to seed retailer key."""
    raw = (retailer or "").strip()
    if not raw:
        raise ValueError("Markt fehlt.")
    key = raw.lower()
    if key in RETAILER_TO_STORE:
        return key
    mapped = STORE_TO_RETAILER.get(raw) or STORE_TO_RETAILER.get(raw.replace("ue", "ü"))
    # Exact German labels in map
    for store_name, slug in STORE_TO_RETAILER.items():
        if store_name.lower() == key:
            return slug
    if mapped:
        return mapped
    raise ValueError(f"Unbekannter Markt: {retailer}")


def import_store_catalog(
    db: Session,
    retailer: str,
    *,
    enrich_photos: bool = True,
) -> dict[str, Any]:
    """Import seed rows for one retailer; enrich missing photos via Open Food Facts once."""
    key = resolve_retailer_key(retailer)
    # Enrich once, then import without a second OFF round-trip.
    cache = import_seed_into_cache(db, key, enrich_photos=enrich_photos)
    products = import_seed_into_products(db, key, enrich_photos=False)
    # Copy OFF images from cache onto products that still lack them
    photos = int(cache.get("photos_enriched") or 0)
    if enrich_photos and photos:
        from app.models.entities import Product

        for row in _seed_rows_for_retailer(key):
            code = str(row.get("barcode") or "").strip()
            cached = db.get(CatalogCache, code) if code else None
            if not cached or not cached.image_url:
                continue
            existing = db.scalar(
                select(Product).where(Product.barcode == code, Product.deleted_at.is_(None))
            )
            if existing and not existing.image_url:
                existing.image_url = cached.image_url
                existing.version += 1
        db.commit()
    return {
        "retailer": key,
        "store_name": RETAILER_TO_STORE.get(key, key),
        "cache": cache,
        "products": products,
        "total": products.get("total", 0),
        "photos_enriched": photos,
    }
