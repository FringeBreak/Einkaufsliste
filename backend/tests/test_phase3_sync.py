import uuid
from datetime import datetime, timedelta, timezone


def _setup_admin(client):
    client.post("/api/setup", json={"admin_name": "Admin", "pin": "4242"})
    profiles = client.get("/api/auth/profiles").json()
    admin = next(p for p in profiles if p["role"] == "admin")
    client.post("/api/auth/login", json={"profile_id": admin["id"], "pin": "4242"})
    return admin


def test_sync_pull_and_push_create_item(client):
    admin = _setup_admin(client)
    stores = client.get("/api/stores").json()
    store = stores[0]

    pull = client.get("/api/sync/pull")
    assert pull.status_code == 200
    body = pull.json()
    assert body["conflict_policy"] == "last_write_wins_updated_at"
    assert any(s["id"] == store["id"] for s in body["stores"])
    assert any(p["id"] == admin["id"] for p in body["profiles"])

    sync_uuid = str(uuid.uuid4())
    mutation_id = str(uuid.uuid4())
    now = datetime.now(timezone.utc).isoformat()
    push = client.post(
        "/api/sync/push",
        json={
            "mutations": [
                {
                    "client_mutation_id": mutation_id,
                    "entity_type": "item",
                    "op": "upsert",
                    "sync_uuid": sync_uuid,
                    "base_version": 0,
                    "client_updated_at": now,
                    "payload": {
                        "name": "Offline-Milch",
                        "quantity": "2",
                        "unit": "l",
                        "urgency": "urgent",
                        "store_id": store["id"],
                        "notes": "aus dem Keller",
                    },
                }
            ]
        },
    )
    assert push.status_code == 200
    result = push.json()["results"][0]
    assert result["status"] == "applied"
    assert result["entity"]["name"] == "Offline-Milch"
    assert result["entity"]["sync_uuid"] == sync_uuid

    # Idempotent replay
    again = client.post(
        "/api/sync/push",
        json={
            "mutations": [
                {
                    "client_mutation_id": mutation_id,
                    "entity_type": "item",
                    "op": "upsert",
                    "sync_uuid": sync_uuid,
                    "base_version": 0,
                    "client_updated_at": now,
                    "payload": {"name": "Offline-Milch", "quantity": "2", "unit": "l", "store_id": store["id"]},
                }
            ]
        },
    )
    assert again.json()["results"][0]["status"] == "duplicate"

    items = client.get(f"/api/items?store_id={store['id']}").json()
    assert any(i["name"] == "Offline-Milch" for i in items)


def test_sync_lww_conflict(client):
    _setup_admin(client)
    stores = client.get("/api/stores").json()
    store_id = stores[0]["id"]
    created = client.post(
        "/api/items",
        json={"name": "Käse", "quantity": "1", "unit": "packung", "urgency": "soon", "store_id": store_id},
    ).json()

    older = (datetime.now(timezone.utc) - timedelta(hours=2)).isoformat()
    push = client.post(
        "/api/sync/push",
        json={
            "mutations": [
                {
                    "client_mutation_id": str(uuid.uuid4()),
                    "entity_type": "item",
                    "op": "upsert",
                    "sync_uuid": created["sync_uuid"],
                    "base_version": created["version"],
                    "client_updated_at": older,
                    "payload": {
                        "name": "Alter Käse",
                        "quantity": "1",
                        "unit": "packung",
                        "store_id": store_id,
                    },
                }
            ]
        },
    )
    assert push.status_code == 200
    result = push.json()["results"][0]
    assert result["status"] == "conflict"
    assert result["entity"]["name"] == "Käse"

    newer = (datetime.now(timezone.utc) + timedelta(seconds=5)).isoformat()
    win = client.post(
        "/api/sync/push",
        json={
            "mutations": [
                {
                    "client_mutation_id": str(uuid.uuid4()),
                    "entity_type": "item",
                    "op": "upsert",
                    "sync_uuid": created["sync_uuid"],
                    "base_version": created["version"],
                    "client_updated_at": newer,
                    "payload": {
                        "name": "Frischer Käse",
                        "quantity": "2",
                        "unit": "packung",
                        "store_id": store_id,
                    },
                }
            ]
        },
    )
    assert win.json()["results"][0]["status"] == "applied"
    assert win.json()["results"][0]["entity"]["name"] == "Frischer Käse"


def test_sync_purchase_and_pull_since(client):
    _setup_admin(client)
    stores = client.get("/api/stores").json()
    store_id = stores[0]["id"]
    item = client.post(
        "/api/items",
        json={"name": "Brot", "quantity": "1", "unit": "stueck", "urgency": "normal", "store_id": store_id},
    ).json()

    before = (datetime.now(timezone.utc) - timedelta(seconds=2)).isoformat()
    mut = str(uuid.uuid4())
    push = client.post(
        "/api/sync/push",
        json={
            "mutations": [
                {
                    "client_mutation_id": mut,
                    "entity_type": "item",
                    "op": "purchase",
                    "sync_uuid": item["sync_uuid"],
                    "base_version": item["version"],
                    "client_updated_at": datetime.now(timezone.utc).isoformat(),
                    "payload": {"price": "2.50"},
                }
            ]
        },
    )
    assert push.json()["results"][0]["status"] == "applied"
    assert push.json()["results"][0]["entity"]["status"] == "purchased"

    pulled = client.get("/api/sync/pull", params={"since": before}).json()
    assert any(i["sync_uuid"] == item["sync_uuid"] and i["status"] == "purchased" for i in pulled["items"])

    status = client.get("/api/sync/status")
    assert status.status_code == 200
    assert status.json()["enabled"] is True
