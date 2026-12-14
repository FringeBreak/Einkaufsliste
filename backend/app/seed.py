"""Idempotent first-run seed: categories + app version. No preset stores."""

from __future__ import annotations

from app.core.db import SessionLocal
from app.services.admin import seed_default_categories

APP_VERSION = "1.0.0"


def seed_app() -> None:
    """Prepare a sensible empty first run.

    - Default shopping categories (Obst, Getränke, …)
    - app_meta.app_version = 1.0.0
    - Does **not** create stores — the admin adds markets after setup
    - Does **not** bulk-import catalog products into the live catalog
    """
    db = SessionLocal()
    try:
        seed_default_categories(db)
        from app.services import auth as auth_service

        meta = auth_service.get_or_create_meta(db)
        if getattr(meta, "app_version", None) != APP_VERSION:
            meta.app_version = APP_VERSION
            db.commit()
    finally:
        db.close()


# Backwards-compatible alias (Docker CMD / docs may still call seed_stores)
def seed_stores() -> None:
    seed_app()


if __name__ == "__main__":
    seed_app()
    print("Seed complete (categories + version; no preset stores).")
