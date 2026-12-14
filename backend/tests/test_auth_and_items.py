from app.core.config import get_settings


def test_health(client):
    res = client.get("/api/health")
    assert res.status_code == 200
    assert res.json()["status"] in {"ok", "degraded"}


def test_setup_login_and_lockout(client):
    status = client.get("/api/setup/status")
    assert status.json()["setup_completed"] is False

    setup = client.post(
        "/api/setup",
        json={"admin_name": "Sascha", "pin": "1234"},
    )
    assert setup.status_code == 200
    assert setup.json()["role"] == "admin"
    assert setup.json()["requires_pin"] is True

    # Second setup rejected
    again = client.post("/api/setup", json={"admin_name": "X", "pin": "9999"})
    assert again.status_code == 400

    profiles = client.get("/api/auth/profiles").json()
    assert len(profiles) == 2
    admin = next(p for p in profiles if p["role"] == "admin")
    guest = next(p for p in profiles if p["role"] == "guest")
    assert guest["requires_pin"] is False

    # Wrong PIN
    bad = client.post("/api/auth/login", json={"profile_id": admin["id"], "pin": "0000"})
    assert bad.status_code == 401

    # Guest login without PIN
    guest_login = client.post("/api/auth/login", json={"profile_id": guest["id"]})
    assert guest_login.status_code == 200

    # Admin correct PIN
    good = client.post("/api/auth/login", json={"profile_id": admin["id"], "pin": "1234"})
    assert good.status_code == 200
    assert good.json()["profile"]["name"] == "Sascha"

    me = client.get("/api/auth/me")
    assert me.status_code == 200

    # Lockout after max failed attempts on a fresh profile isn't retested here for admin
    # because session already established; create via remaining attempts on logout path:
    client.post("/api/auth/logout")
    settings = get_settings()
    for _ in range(settings.max_failed_pin_attempts):
        client.post("/api/auth/login", json={"profile_id": admin["id"], "pin": "9999"})
    locked = client.post("/api/auth/login", json={"profile_id": admin["id"], "pin": "1234"})
    assert locked.status_code == 429


def test_items_flow(client):
    client.post("/api/setup", json={"admin_name": "Admin", "pin": "4242"})
    profiles = client.get("/api/auth/profiles").json()
    admin = next(p for p in profiles if p["role"] == "admin")
    client.post("/api/auth/login", json={"profile_id": admin["id"], "pin": "4242"})

    stores = client.get("/api/stores").json()
    assert len(stores) == 9
    assert {s["name"] for s in stores} >= {
        "Aldi Süd",
        "Edeka",
        "Rossmann",
        "dm",
        "Toom",
        "Apotheke",
        "Getränkemarkt",
        "Penny",
        "Bäcker",
    }
    store_id = next(s["id"] for s in stores if s["name"] == "Aldi Süd")

    created = client.post(
        "/api/items",
        json={
            "name": "Milch",
            "quantity": "2",
            "unit": "l",
            "urgency": "urgent",
            "store_id": store_id,
            "notes": "Haltbar",
        },
    )
    assert created.status_code == 201
    item = created.json()
    assert item["requester"]["name"] == "Admin"
    assert item["sync_uuid"]
    assert item["version"] == 1

    home = client.get("/api/home").json()
    assert home["online"] is True
    assert "sync" in home["sync_message"].lower()
    assert any(i["name"] == "Milch" for i in home["urgent_items"])
    aldi = next(s for s in home["stores"] if s["name"] == "Aldi Süd")
    assert aldi["open_count"] == 1
    assert aldi["urgent_count"] == 1

    purchased = client.post(f"/api/items/{item['id']}/purchase")
    assert purchased.status_code == 200
    assert purchased.json()["status"] == "purchased"
    assert purchased.json()["buyer"]["name"] == "Admin"

    archived = client.post(f"/api/items/{item['id']}/archive")
    assert archived.status_code == 200
    assert archived.json()["status"] == "archived"

    # Missing required fields rejected
    bad_item = client.post(
        "/api/items",
        json={"name": "Brot", "store_id": store_id, "urgency": "normal"},
    )
    assert bad_item.status_code == 422
