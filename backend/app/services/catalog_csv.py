"""Curated CSV catalog import (preferred over thin retailer scrape)."""

from __future__ import annotations

import csv
import io
from typing import Any

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.entities import Category, Product, Store, Unit
from app.services.products import normalize_barcode


def _unit(raw: str | None) -> Unit:
    try:
        return Unit((raw or "stueck").strip().lower())
    except ValueError:
        return Unit.stueck


def _resolve_store(db: Session, name: str | None) -> Store | None:
    if not name or not name.strip():
        return None
    needle = name.strip().lower()
    stores = list(db.scalars(select(Store).where(Store.deleted_at.is_(None))))
    for s in stores:
        if s.name.lower() == needle:
            return s
    for s in stores:
        if needle in s.name.lower() or s.name.lower() in needle:
            return s
    return None


def _resolve_category(db: Session, name: str | None) -> Category | None:
    if not name or not name.strip():
        return None
    needle = name.strip().lower()
    cats = list(db.scalars(select(Category).where(Category.deleted_at.is_(None))))
    for c in cats:
        if c.name.lower() == needle:
            return c
    for c in cats:
        if needle in c.name.lower():
            return c
    return None


def import_products_csv(db: Session, raw: bytes | str) -> dict[str, Any]:
    """
    CSV columns (header required, case-insensitive):
      name (required), barcode, store, category, unit, notes
    """
    text = raw.decode("utf-8-sig") if isinstance(raw, (bytes, bytearray)) else raw
    reader = csv.DictReader(io.StringIO(text))
    if not reader.fieldnames:
        raise ValueError("CSV ohne Kopfzeile.")

    def col(*names: str) -> str | None:
        lower = { (f or "").strip().lower(): f for f in reader.fieldnames or [] }
        for n in names:
            if n in lower:
                return lower[n]
        return None

    name_k = col("name", "artikel", "product", "produkt")
    if not name_k:
        raise ValueError("CSV braucht Spalte „name“.")
    barcode_k = col("barcode", "ean", "gtin")
    store_k = col("store", "geschäft", "geschaeft", "markt", "retailer")
    category_k = col("category", "kategorie")
    unit_k = col("unit", "einheit")
    notes_k = col("notes", "notiz", "notizen")

    created = updated = skipped = 0
    for row in reader:
        name = (row.get(name_k) or "").strip()
        if not name:
            skipped += 1
            continue
        barcode = normalize_barcode(row.get(barcode_k) if barcode_k else None)
        store = _resolve_store(db, row.get(store_k) if store_k else None)
        category = _resolve_category(db, row.get(category_k) if category_k else None)
        unit = _unit(row.get(unit_k) if unit_k else None)
        notes = (row.get(notes_k) or "").strip() or None if notes_k else None

        existing = None
        if barcode:
            existing = db.scalar(
                select(Product).where(Product.barcode == barcode, Product.deleted_at.is_(None))
            )
        if existing is None:
            existing = db.scalar(
                select(Product).where(Product.name == name, Product.deleted_at.is_(None))
            )

        if existing:
            existing.name = name
            existing.default_unit = unit
            if store:
                existing.preferred_store_id = store.id
            if category:
                existing.category_id = category.id
            if barcode:
                existing.barcode = barcode
            if notes is not None:
                existing.notes = notes
            existing.source = existing.source or "csv"
            existing.is_active = True
            existing.version = (existing.version or 1) + 1
            updated += 1
        else:
            db.add(
                Product(
                    name=name,
                    default_unit=unit,
                    preferred_store_id=store.id if store else None,
                    category_id=category.id if category else None,
                    barcode=barcode,
                    notes=notes,
                    source="csv",
                    is_active=True,
                )
            )
            created += 1

    db.commit()
    return {
        "created": created,
        "updated": updated,
        "skipped": skipped,
        "total": created + updated,
    }
