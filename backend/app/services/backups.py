from __future__ import annotations

import gzip
import logging
import os
import re
import subprocess
from datetime import datetime, timedelta, timezone
from pathlib import Path
from urllib.parse import unquote, urlparse

from fastapi import HTTPException
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.security import utcnow
from app.services import auth as auth_service
from app.services import audit as audit_service
from app.models.entities import Profile

logger = logging.getLogger(__name__)

SAFE_NAME = re.compile(r"^einkaufsliste-\d{8}-\d{6}\.sql\.gz$")


def backup_dir() -> Path:
    settings = get_settings()
    path = Path(settings.backup_dir)
    path.mkdir(parents=True, exist_ok=True)
    return path


def _pg_env_from_url(database_url: str) -> tuple[dict[str, str], str]:
    """Return env overrides + db name for pg_dump/psql."""
    # sqlalchemy URL: postgresql+psycopg://user:pass@host:5432/db
    url = database_url.replace("postgresql+psycopg://", "postgresql://", 1)
    parsed = urlparse(url)
    env = os.environ.copy()
    if parsed.username:
        env["PGUSER"] = unquote(parsed.username)
    if parsed.password:
        env["PGPASSWORD"] = unquote(parsed.password)
    if parsed.hostname:
        env["PGHOST"] = parsed.hostname
    if parsed.port:
        env["PGPORT"] = str(parsed.port)
    db = (parsed.path or "/einkaufsliste").lstrip("/") or "einkaufsliste"
    return env, db


def list_backups(db: Session) -> dict:
    settings = get_settings()
    meta = auth_service.get_or_create_meta(db)
    retention = getattr(meta, "backup_retention_days", None) or settings.backup_retention_days
    items = []
    root = backup_dir()
    for path in sorted(root.glob("einkaufsliste-*.sql.gz"), reverse=True):
        if not SAFE_NAME.match(path.name):
            continue
        stat = path.stat()
        created = datetime.fromtimestamp(stat.st_mtime, tz=timezone.utc)
        items.append(
            {
                "filename": path.name,
                "size_bytes": stat.st_size,
                "created_at": created,
                "path_hint": f"einkauf-backups/{path.name}",
            }
        )
    return {
        "backups": items,
        "retention_days": int(retention),
        "last_backup_at": meta.last_backup_at,
        "backup_dir": str(root),
    }


def create_backup(db: Session, actor: Profile | None = None) -> dict:
    settings = get_settings()
    env, dbname = _pg_env_from_url(settings.database_url)
    stamp = utcnow().strftime("%Y%m%d-%H%M%S")
    filename = f"einkaufsliste-{stamp}.sql.gz"
    target = backup_dir() / filename

    # Prefer pg_dump; fall back to plain SQL via psql if needed
    try:
        proc = subprocess.run(
            ["pg_dump", "--no-owner", "--no-acl", "-d", dbname],
            env=env,
            check=True,
            capture_output=True,
        )
    except FileNotFoundError as exc:
        raise HTTPException(
            status_code=500,
            detail="pg_dump fehlt im API-Container. Image neu bauen.",
        ) from exc
    except subprocess.CalledProcessError as exc:
        logger.error("pg_dump failed: %s", exc.stderr.decode(errors="ignore"))
        raise HTTPException(status_code=500, detail="Backup fehlgeschlagen (pg_dump).") from exc

    with gzip.open(target, "wb") as fh:
        fh.write(proc.stdout)

    apply_retention(db)
    meta = auth_service.get_or_create_meta(db)
    meta.last_backup_at = utcnow()
    if actor:
        audit_service.log_action(
            db,
            actor=actor,
            action="backup_create",
            entity_type="backup",
            detail=filename,
            commit=False,
        )
    db.commit()

    stat = target.stat()
    return {
        "filename": filename,
        "size_bytes": stat.st_size,
        "created_at": datetime.fromtimestamp(stat.st_mtime, tz=timezone.utc),
        "path_hint": f"einkauf-backups/{filename}",
    }


def apply_retention(db: Session) -> int:
    settings = get_settings()
    meta = auth_service.get_or_create_meta(db)
    days = getattr(meta, "backup_retention_days", None) or settings.backup_retention_days
    cutoff = utcnow() - timedelta(days=int(days))
    removed = 0
    for path in backup_dir().glob("einkaufsliste-*.sql.gz"):
        if not SAFE_NAME.match(path.name):
            continue
        mtime = datetime.fromtimestamp(path.stat().st_mtime, tz=timezone.utc)
        if mtime < cutoff:
            path.unlink(missing_ok=True)
            removed += 1
    return removed


def resolve_backup_file(filename: str) -> Path:
    name = Path(filename).name
    if not SAFE_NAME.match(name):
        raise HTTPException(status_code=400, detail="Ungültiger Backup-Dateiname.")
    path = backup_dir() / name
    if not path.is_file():
        raise HTTPException(status_code=404, detail="Backup nicht gefunden.")
    return path


def restore_backup(db: Session, actor: Profile, filename: str, confirm: bool) -> dict:
    if not confirm:
        raise HTTPException(status_code=400, detail="Wiederherstellung muss bestätigt werden.")
    path = resolve_backup_file(filename)
    settings = get_settings()
    env, dbname = _pg_env_from_url(settings.database_url)

    # Safety snapshot first
    try:
        create_backup(db, actor=actor)
    except Exception:  # noqa: BLE001
        logger.exception("Pre-restore safety backup failed")

    with gzip.open(path, "rb") as fh:
        sql = fh.read()

    try:
        subprocess.run(
            ["psql", "-d", dbname, "-v", "ON_ERROR_STOP=1"],
            env=env,
            input=sql,
            check=True,
            capture_output=True,
        )
    except FileNotFoundError as exc:
        raise HTTPException(status_code=500, detail="psql fehlt im API-Container.") from exc
    except subprocess.CalledProcessError as exc:
        logger.error("restore failed: %s", exc.stderr.decode(errors="ignore"))
        raise HTTPException(status_code=500, detail="Wiederherstellung fehlgeschlagen.") from exc

    audit_service.log_action(
        db,
        actor=actor,
        action="backup_restore",
        entity_type="backup",
        detail=filename,
        commit=True,
    )
    return {"status": "ok", "filename": filename}
