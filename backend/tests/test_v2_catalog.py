from pathlib import Path

from app.services.catalog.lookup import seed_lookup


def _login_admin(client):
    client.post("/api/setup", json={"admin_name": "Admin", "pin": "1234"})
    return client.post("/api/auth/login", json={"profile_id": 1, "pin": "1234"})


def test_theme_pack_default_and_update(client):
    _login_admin(client)
    me = client.get("/api/auth/me").json()
    assert me["profile"]["theme_pack"] == "frischmarkt"

    res = client.put("/api/auth/me/theme", json={"theme_pack": "ladenlicht"})
    assert res.status_code == 200
    assert res.json()["profile"]["theme_pack"] == "ladenlicht"

    legacy = client.put("/api/auth/me/theme", json={"theme_pack": "kuehlregal"})
    assert legacy.status_code == 200
    assert legacy.json()["profile"]["theme_pack"] == "ladenlicht"

    kitchen = client.put("/api/auth/me/theme", json={"theme_pack": "familienkueche"})
    assert kitchen.status_code == 200
    assert kitchen.json()["profile"]["theme_pack"] == "familienkueche"

    bad = client.put("/api/auth/me/theme", json={"theme_pack": "neon-purple"})
    assert bad.status_code == 400


def test_stores_have_logo_key(client):
    _login_admin(client)
    stores = client.get("/api/stores").json()
    assert len(stores) == 9
    aldi = next(s for s in stores if s["name"] == "Aldi Süd")
    assert aldi["logo_key"] == "aldi-sued"


def test_barcode_seed_suggestion(client):
    _login_admin(client)
    # Seed file should resolve without network
    hit = seed_lookup("4008400404621")
    assert hit is not None
    assert "Milka" in hit.name

    res = client.get("/api/products/barcode/4008400404621")
    assert res.status_code == 200
    body = res.json()
    assert body["found"] is False
    assert body["suggestion"] is not None
    assert body["suggestion"]["source"] == "retailer"
    assert "Milka" in body["suggestion"]["name"]


def test_create_product_with_image_upload(client, tmp_path):
    _login_admin(client)
    created = client.post(
        "/api/products",
        json={
            "name": "Testprodukt",
            "default_unit": "stueck",
            "barcode": "9999999999999",
            "is_active": True,
        },
    )
    assert created.status_code == 201
    pid = created.json()["id"]

    png = Path(tmp_path) / "t.png"
    # minimal 1x1 PNG
    png.write_bytes(
        bytes.fromhex(
            "89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c489"
            "0000000a49444154789c63000100000500010d0a2db40000000049454e44ae426082"
        )
    )
    with png.open("rb") as fh:
        up = client.post(
            f"/api/products/{pid}/image",
            files={"file": ("t.png", fh, "image/png")},
        )
    assert up.status_code == 200
    assert up.json()["image_url"].startswith("/api/media/")


def test_items_include_product_image_and_patch_product(client, tmp_path):
    _login_admin(client)
    stores = client.get("/api/stores").json()
    store_id = stores[0]["id"]

    created = client.post(
        "/api/products",
        json={
            "name": "Bildprodukt",
            "default_unit": "stueck",
            "preferred_store_id": store_id,
            "is_active": True,
        },
    )
    assert created.status_code == 201
    pid = created.json()["id"]

    png = tmp_path / "p.png"
    png.write_bytes(
        bytes.fromhex(
            "89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c489"
            "0000000a49444154789c63000100000500010d0a2db40000000049454e44ae426082"
        )
    )
    with png.open("rb") as fh:
        up = client.post(
            f"/api/products/{pid}/image",
            files={"file": ("p.png", fh, "image/png")},
        )
    assert up.status_code == 200
    image_url = up.json()["image_url"]
    assert image_url.startswith("/api/media/")

    item = client.post(
        "/api/items",
        json={
            "name": "Bildprodukt",
            "quantity": "1",
            "unit": "stueck",
            "store_id": store_id,
            "product_id": pid,
            "urgency": "normal",
        },
    )
    assert item.status_code == 201
    listed = client.get(f"/api/items?store_id={store_id}&status=open").json()
    hit = next(row for row in listed if row["product_id"] == pid)
    assert hit["image_url"] == image_url

    patched = client.patch(
        f"/api/products/{pid}",
        json={
            "name": "Bildprodukt Plus",
            "default_unit": "packung",
            "preferred_store_id": store_id,
            "is_active": True,
        },
    )
    assert patched.status_code == 200
    assert patched.json()["name"] == "Bildprodukt Plus"
    assert patched.json()["default_unit"] == "packung"

    got = client.get(f"/api/products/{pid}").json()
    assert got["name"] == "Bildprodukt Plus"
