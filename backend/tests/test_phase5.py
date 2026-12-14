import gzip
import os
import time
from unittest import mock


def _setup_admin(client):
    client.post("/api/setup", json={"admin_name": "Admin", "pin": "4242"})
    profiles = client.get("/api/auth/profiles").json()
    admin = next(p for p in profiles if p["role"] == "admin")
    client.post("/api/auth/login", json={"profile_id": admin["id"], "pin": "4242"})
    return admin


def test_push_prefs_and_subscribe(client, monkeypatch):
    _setup_admin(client)

    status = client.get("/api/push/status")
    assert status.status_code == 200
    assert "http_lan_note" in status.json()

    prefs = client.get("/api/push/prefs")
    assert prefs.status_code == 200
    assert prefs.json()["push_enabled"] is False

    updated = client.put(
        "/api/push/prefs",
        json={
            "push_enabled": True,
            "notify_urgent": True,
            "notify_shopping_start": False,
            "notify_urgent_reminder": True,
            "quiet_start": "22:00",
            "quiet_end": "07:00",
        },
    )
    assert updated.status_code == 200
    assert updated.json()["notify_shopping_start"] is False
    assert updated.json()["quiet_start"] == "22:00"

    # Without VAPID keys subscribe is 503
    bad = client.post(
        "/api/push/subscribe",
        json={"endpoint": "https://example.com/push/1", "keys": {"p256dh": "x", "auth": "y"}},
    )
    assert bad.status_code == 503

    monkeypatch.setenv("VAPID_PUBLIC_KEY", "BPublicTestKey")
    monkeypatch.setenv("VAPID_PRIVATE_KEY", "PrivateTestKey")
    from app.core.config import get_settings

    get_settings.cache_clear()

    ok = client.post(
        "/api/push/subscribe",
        json={"endpoint": "https://example.com/push/1", "keys": {"p256dh": "x", "auth": "y"}},
    )
    assert ok.status_code == 200
    prefs2 = client.get("/api/push/prefs").json()
    assert prefs2["subscription_count"] >= 1
    assert prefs2["push_enabled"] is True

    un = client.delete("/api/push/subscribe")
    assert un.status_code == 200
    get_settings.cache_clear()


def test_backup_create_list_retention(client, monkeypatch, tmp_path):
    _setup_admin(client)
    client.post("/api/admin/unlock", json={"pin": "4242"})

    from app.core.config import get_settings

    monkeypatch.setenv("BACKUP_DIR", str(tmp_path))
    get_settings.cache_clear()

    fake_sql = b"-- fake dump\nSELECT 1;\n"

    def fake_run(cmd, **kwargs):
        class R:
            stdout = fake_sql
            stderr = b""
            returncode = 0

        if cmd[0] == "pg_dump":
            return R()
        raise AssertionError(cmd)

    with mock.patch("app.services.backups.subprocess.run", side_effect=fake_run):
        created = client.post("/api/admin/backups/create")
    assert created.status_code == 200
    body = created.json()
    assert body["filename"].startswith("einkaufsliste-")
    assert (tmp_path / body["filename"]).is_file()

    listed = client.get("/api/admin/backups")
    assert listed.status_code == 200
    assert any(b["filename"] == body["filename"] for b in listed.json()["backups"])
    assert listed.json()["retention_days"] == 7

    # retention removes old
    old = tmp_path / "einkaufsliste-20200101-000000.sql.gz"
    with gzip.open(old, "wb") as fh:
        fh.write(b"old")
    old_ts = time.time() - 40 * 24 * 3600
    os.utime(old, (old_ts, old_ts))

    with mock.patch("app.services.backups.subprocess.run", side_effect=fake_run):
        client.post("/api/admin/backups/create")
    assert not old.exists()

    get_settings.cache_clear()


def test_backup_restore_requires_confirm(client, monkeypatch, tmp_path):
    _setup_admin(client)
    client.post("/api/admin/unlock", json={"pin": "4242"})
    from app.core.config import get_settings

    monkeypatch.setenv("BACKUP_DIR", str(tmp_path))
    get_settings.cache_clear()

    name = "einkaufsliste-20261115-120000.sql.gz"
    with gzip.open(tmp_path / name, "wb") as fh:
        fh.write(b"SELECT 1;")

    denied = client.post("/api/admin/backups/restore", json={"filename": name, "confirm": False})
    assert denied.status_code == 400

    get_settings.cache_clear()
