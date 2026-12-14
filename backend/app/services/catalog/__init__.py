"""Pluggable barcode catalog providers (retailer first, then Open Food Facts)."""

from app.services.catalog.lookup import CatalogHit, lookup_external

__all__ = ["CatalogHit", "lookup_external"]
