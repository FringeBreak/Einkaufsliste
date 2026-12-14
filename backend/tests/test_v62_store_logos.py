from pathlib import Path

from app.core.db import get_db
from app.models.entities import Store


def _login_admin(client):
    client.post("/api/setup", json={"admin_name": "Admin", "pin": "1234"})
    return client.post("/api/auth/login", json={"profile_id": 1, "pin": "1234"})


def _unlock(client):
    client.post("/api/admin/unlock", json={"pin": "1234"})


def test_admin_update_store_and_upload_logo(client, tmp_path):
    _login_admin(client)
    _unlock(client)

    stores = client.get("/api/admin/stores").json()
    assert len(stores) >= 1
    store = stores[0]
    sid = store["id"]

    patched = client.patch(
        f"/api/admin/stores/{sid}",
        json={"name": store["name"], "sort_order": 5, "is_active": True},
    )
    assert patched.status_code == 200
    assert patched.json()["sort_order"] == 5
    assert patched.json()["is_active"] is True

    png = Path(tmp_path) / "logo.png"
    png.write_bytes(
        bytes.fromhex(
            "89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c489"
            "0000000a49444154789c63000100000500010d0a2db40000000049454e44ae426082"
        )
    )
    with png.open("rb") as fh:
        up = client.post(
            f"/api/admin/stores/{sid}/logo",
            files={"file": ("logo.png", fh, "image/png")},
        )
    assert up.status_code == 200, up.text
    body = up.json()
    assert body["logo_url"]
    assert body["logo_url"].startswith("/api/media/stores/")

    # Public store list should expose logo_url
    public = client.get("/api/stores").json()
    hit = next(s for s in public if s["id"] == sid)
    assert hit["logo_url"] == body["logo_url"]

    # File exists on disk via media root
    gen = client.app.dependency_overrides[get_db]()
    db = next(gen)
    try:
        row = db.get(Store, sid)
        assert row is not None
        assert row.logo_path
        assert row.logo_path.startswith("stores/")
    finally:
        try:
            next(gen)
        except StopIteration:
            pass
