def _setup_admin(client):
    client.post("/api/setup", json={"admin_name": "Admin", "pin": "4242"})
    profiles = client.get("/api/auth/profiles").json()
    admin = next(p for p in profiles if p["role"] == "admin")
    client.post("/api/auth/login", json={"profile_id": admin["id"], "pin": "4242"})
    return admin


def test_shopping_mode_and_presence(client):
    _setup_admin(client)
    stores = client.get("/api/stores").json()
    store_id = stores[0]["id"]
    client.post(
        "/api/items",
        json={"name": "Butter", "quantity": "1", "unit": "packung", "urgency": "soon", "store_id": store_id},
    )

    start = client.post("/api/shopping/start", json={"store_id": store_id})
    assert start.status_code == 200
    session_id = start.json()["session_id"]

    presence = client.get("/api/shopping/presence").json()
    assert any(p["store_id"] == store_id for p in presence)

    mode = client.get(f"/api/shopping/stores/{store_id}")
    assert mode.status_code == 200
    assert mode.json()["session_id"] == session_id
    assert any(i["name"] == "Butter" for i in mode.json()["items"])

    item_id = next(i["id"] for i in mode.json()["items"] if i["name"] == "Butter")
    nf = client.post(f"/api/shopping/items/{item_id}/not-found")
    assert nf.status_code == 200
    assert nf.json()["status"] == "not_found"

    bought = client.post(f"/api/shopping/items/{item_id}/purchase", json={"price": "1.49"})
    assert bought.status_code == 200
    assert bought.json()["status"] == "purchased"
    assert float(bought.json()["price"]) == 1.49

    end = client.post("/api/shopping/end")
    assert end.status_code == 200


def test_admin_pin_profiles_trash(client):
    _setup_admin(client)
    status = client.get("/api/admin/status")
    assert status.status_code == 200
    assert status.json()["admin_pin_set"] is False

    locked = client.get("/api/admin/profiles")
    assert locked.status_code == 403

    # Unlock with the admin's own login PIN (no second account / no mandatory admin PIN)
    unlock = client.post("/api/admin/unlock", json={"pin": "4242"})
    assert unlock.status_code == 200

    profiles = client.get("/api/admin/profiles")
    assert profiles.status_code == 200
    assert len(profiles.json()) >= 2

    # Optional separate Admin-Bereich-PIN can still be set
    set_pin = client.post("/api/admin/pin", json={"pin": "9999", "pin_confirm": "9999"})
    assert set_pin.status_code == 200

    created = client.post(
        "/api/admin/profiles",
        json={"name": "Kind", "role": "user", "pin": "1111"},
    )
    assert created.status_code == 200

    cats = client.get("/api/admin/categories")
    # may be empty until seed in docker; create one
    cat = client.post(
        "/api/admin/categories",
        json={"name": "Testkat", "sort_order": 1, "is_active": True},
    )
    assert cat.status_code == 200

    stores = client.get("/api/stores").json()
    store_id = stores[0]["id"]
    item = client.post(
        "/api/items",
        json={"name": "Müll", "quantity": "1", "unit": "stueck", "urgency": "normal", "store_id": store_id},
    ).json()
    deleted = client.delete(f"/api/items/{item['id']}")
    assert deleted.status_code == 204

    trash = client.get("/api/admin/trash")
    assert trash.status_code == 200
    assert any(t["name"] == "Müll" for t in trash.json())

    restore = client.post(f"/api/admin/trash/{item['id']}/restore")
    assert restore.status_code == 200

    guest = client.put(
        "/api/admin/guest-rights",
        json={"guest_can_add": False, "guest_can_shop": True, "guest_can_see_prices": False},
    )
    assert guest.status_code == 200

    audit = client.get("/api/admin/audit")
    assert audit.status_code == 200
    assert len(audit.json()) >= 1
