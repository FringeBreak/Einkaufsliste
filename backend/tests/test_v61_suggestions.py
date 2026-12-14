from app.core.db import get_db
from app.services.admin import seed_default_categories
from app.services.catalog.lookup import import_seed_into_cache, import_seed_into_products


def _login_admin(client):
    client.post("/api/setup", json={"admin_name": "Admin", "pin": "1234"})
    return client.post("/api/auth/login", json={"profile_id": 1, "pin": "1234"})


def _session(client):
    gen = client.app.dependency_overrides[get_db]()
    db = next(gen)
    return db, gen


def test_product_filter_by_store_and_category(client):
    _login_admin(client)
    db, gen = _session(client)
    try:
        seed_default_categories(db)
        import_seed_into_cache(db)
        result = import_seed_into_products(db)
        assert result["created"] + result["updated"] >= 1
    finally:
        try:
            next(gen)
        except StopIteration:
            pass

    stores = client.get("/api/stores").json()
    aldi = next(s for s in stores if s["name"] == "Aldi Süd")
    cats = client.get("/api/categories").json()
    sonstiges = next(c for c in cats if c["name"] == "Sonstiges")

    filtered = client.get(
        f"/api/products?store_id={aldi['id']}&category_id={sonstiges['id']}"
    ).json()
    assert isinstance(filtered, list)
    assert len(filtered) >= 1
    assert all(p.get("preferred_store_id") == aldi["id"] for p in filtered)
    assert all(p.get("category_id") == sonstiges["id"] for p in filtered)

    q = client.get(
        f"/api/products?store_id={aldi['id']}&category_id={sonstiges['id']}&q=Milka"
    ).json()
    assert len(q) >= 1
    assert all("milka" in p["name"].lower() for p in q)


def test_barcode_lookup_always_returns_body(client):
    _login_admin(client)
    res = client.get("/api/products/barcode/4008400404621")
    assert res.status_code == 200
    body = res.json()
    assert body["barcode"] == "4008400404621"
    # Local miss may still yield retailer seed suggestion
    assert "found" in body
