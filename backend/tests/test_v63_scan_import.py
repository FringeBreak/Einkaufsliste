"""V6.3: chrome-title rejection, OFF preference, per-store import."""

from unittest.mock import patch

from app.core.db import get_db
from app.services.catalog.lookup import (
    CatalogHit,
    import_store_catalog,
    is_retailer_chrome_title,
    list_seed_retailers,
    lookup_external,
    resolve_retailer_key,
)


def _login_admin(client):
    client.post("/api/setup", json={"admin_name": "Admin", "pin": "1234"})
    return client.post("/api/auth/login", json={"profile_id": 1, "pin": "1234"})


def _unlock(client):
    client.post("/api/admin/unlock", json={"pin": "1234"})


def _db_from_client(client):
    gen = client.app.dependency_overrides[get_db]()
    return next(gen)


def test_chrome_title_detection():
    assert is_retailer_chrome_title("ALDI Süd – Gutes für Alle…")
    assert is_retailer_chrome_title("ALDI Sued - Gutes fuer Alle")
    assert is_retailer_chrome_title("Aldi Süd Suche")
    assert not is_retailer_chrome_title("Milsani Frische Vollmilch 1,5%")
    assert not is_retailer_chrome_title("Milka Alpenmilch – ALDI Süd")


def test_ean_4069365382097_prefers_off_over_retailer_chrome(client):
    """Regression: retailer og:title chrome must not win over OFF product name."""
    _login_admin(client)
    ean = "4069365382097"
    chrome = CatalogHit(
        name="ALDI Süd – Gutes für Alle…",
        barcode=ean,
        image_url="https://example.com/shop-logo.png",
        source="retailer",
        source_ref="aldi-sued-live",
    )
    off = CatalogHit(
        name="Milsani Frische Vollmilch 1,5% 1l",
        barcode=ean,
        image_url="https://images.openfoodfacts.org/milch.jpg",
        brand="Milsani",
        source="openfoodfacts",
        source_ref="openfoodfacts",
    )

    with (
        patch("app.services.catalog.lookup.seed_lookup", return_value=None),
        patch("app.services.catalog.lookup.retailer_live_lookup", return_value=chrome),
        patch("app.services.catalog.lookup.openfoodfacts_lookup", return_value=off),
        patch("app.services.catalog.lookup.cache_get", return_value=None),
    ):
        db = _db_from_client(client)
        try:
            hit = lookup_external(db, ean)
        finally:
            db.close()

    assert hit is not None
    assert hit.name == "Milsani Frische Vollmilch 1,5% 1l"
    assert "gutes" not in hit.name.lower()
    assert hit.source == "openfoodfacts"
    assert hit.image_url and "openfoodfacts" in hit.image_url

    # Also via barcode API
    with (
        patch("app.services.catalog.lookup.seed_lookup", return_value=None),
        patch("app.services.catalog.lookup.retailer_live_lookup", return_value=chrome),
        patch("app.services.catalog.lookup.openfoodfacts_lookup", return_value=off),
        patch("app.services.catalog.lookup.cache_get", return_value=None),
    ):
        res = client.get(f"/api/products/barcode/{ean}")
    assert res.status_code == 200
    suggestion = res.json()["suggestion"]
    assert suggestion is not None
    assert suggestion["name"] == "Milsani Frische Vollmilch 1,5% 1l"
    assert suggestion["source"] == "openfoodfacts"


def test_retailer_live_rejects_chrome_html():
    html = """
    <html><head>
    <meta property="og:title" content="ALDI Süd – Gutes für Alle…" />
    <meta property="og:image" content="https://cdn.aldi/logo.png" />
    </head></html>
    """

    class FakeResp:
        status_code = 200
        text = html

    class FakeClient:
        def __init__(self, *a, **k):
            pass

        def __enter__(self):
            return self

        def __exit__(self, *a):
            return False

        def get(self, *a, **k):
            return FakeResp()

    with (
        patch("app.services.catalog.lookup.get_settings") as gs,
        patch("app.services.catalog.lookup.httpx.Client", FakeClient),
    ):
        gs.return_value.retailer_lookup_enabled = True
        gs.return_value.catalog_http_timeout = 5.0
        gs.return_value.off_user_agent = "test"
        from app.services.catalog.lookup import retailer_live_lookup

        assert retailer_live_lookup("4069365382097") is None


def test_resolve_retailer_key():
    assert resolve_retailer_key("aldi-sued") == "aldi-sued"
    assert resolve_retailer_key("Aldi Süd") == "aldi-sued"
    try:
        resolve_retailer_key("unknown-mart")
        assert False, "expected ValueError"
    except ValueError:
        pass


def test_list_seed_retailers_includes_aldi():
    rows = list_seed_retailers()
    keys = {r["retailer"] for r in rows}
    assert "aldi-sued" in keys
    assert all(int(r["count"]) > 0 for r in rows)


def test_import_store_aldi_without_network(client):
    _login_admin(client)
    with patch("app.services.catalog.lookup.openfoodfacts_lookup", return_value=None):
        db = _db_from_client(client)
        try:
            result = import_store_catalog(db, "aldi-sued", enrich_photos=False)
        finally:
            db.close()
    assert result["retailer"] == "aldi-sued"
    assert result["total"] > 0
    assert result["store_name"] == "Aldi Süd"


def test_admin_import_store_endpoint(client):
    _login_admin(client)
    _unlock(client)
    retailers = client.get("/api/admin/catalog/seed-retailers")
    assert retailers.status_code == 200
    assert any(r["retailer"] == "aldi-sued" for r in retailers.json())

    with patch("app.services.catalog.lookup.openfoodfacts_lookup", return_value=None):
        res = client.post(
            "/api/admin/catalog/import-store",
            json={"retailer": "aldi-sued", "enrich_photos": False},
        )
    assert res.status_code == 200
    body = res.json()
    assert body["total"] > 0
    assert body["store_name"] == "Aldi Süd"

    bad = client.post(
        "/api/admin/catalog/import-store",
        json={"retailer": "not-a-store", "enrich_photos": False},
    )
    assert bad.status_code == 400
