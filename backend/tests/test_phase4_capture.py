def _setup_admin(client):
    client.post("/api/setup", json={"admin_name": "Admin", "pin": "4242"})
    profiles = client.get("/api/auth/profiles").json()
    admin = next(p for p in profiles if p["role"] == "admin")
    client.post("/api/auth/login", json={"profile_id": admin["id"], "pin": "4242"})
    return admin


def test_barcode_lookup_create_and_link(client):
    _setup_admin(client)
    stores = client.get("/api/stores").json()
    store_id = stores[0]["id"]

    miss = client.get("/api/products/barcode/4006381333931")
    assert miss.status_code == 200
    assert miss.json()["found"] is False
    assert miss.json()["barcode"] == "4006381333931"

    created = client.post(
        "/api/products",
        json={
            "name": "Milch 3,5%",
            "default_unit": "l",
            "preferred_store_id": store_id,
            "barcode": "4006381333931",
            "is_active": True,
        },
    )
    assert created.status_code == 201
    product = created.json()
    assert product["barcode"] == "4006381333931"
    assert product["name"] == "Milch 3,5%"

    hit = client.get("/api/products/barcode/4006381333931")
    assert hit.status_code == 200
    assert hit.json()["found"] is True
    assert hit.json()["product"]["id"] == product["id"]

    # duplicate barcode rejected
    dup = client.post(
        "/api/products",
        json={"name": "Andere Milch", "default_unit": "l", "barcode": "4006381333931"},
    )
    assert dup.status_code == 409

    other = client.post(
        "/api/products",
        json={"name": "Butter", "default_unit": "packung", "is_active": True},
    ).json()
    linked = client.post(f"/api/products/{other['id']}/barcode", json={"barcode": "5000112586404"})
    assert linked.status_code == 200
    assert linked.json()["barcode"] == "5000112586404"

    item = client.post(
        "/api/items",
        json={
            "name": product["name"],
            "quantity": "1",
            "unit": "l",
            "urgency": "soon",
            "store_id": store_id,
            "product_id": product["id"],
        },
    )
    assert item.status_code == 201
    assert item.json()["name"] == "Milch 3,5%"


def test_admin_product_barcode_patch(client):
    _setup_admin(client)
    unlock = client.post("/api/admin/unlock", json={"pin": "4242"})
    assert unlock.status_code == 200

    created = client.post(
        "/api/admin/products",
        json={"name": "Joghurt", "default_unit": "becher", "barcode": "1234567890123", "is_active": True},
    )
    # becher may fail enum — use stueck
    if created.status_code != 200:
        created = client.post(
            "/api/admin/products",
            json={"name": "Joghurt", "default_unit": "stueck", "barcode": "1234567890123", "is_active": True},
        )
    assert created.status_code == 200
    assert created.json()["barcode"] == "1234567890123"

    patched = client.patch(
        f"/api/admin/products/{created.json()['id']}",
        json={"name": "Joghurt Natur", "default_unit": "stueck", "barcode": "1234567890999", "is_active": True},
    )
    assert patched.status_code == 200
    assert patched.json()["barcode"] == "1234567890999"
