from __future__ import annotations

import logging
import threading
import time
from datetime import datetime, timezone

from app.core.config import get_settings
from app.core.db import SessionLocal

logger = logging.getLogger(__name__)

_stop = threading.Event()
_thread: threading.Thread | None = None
_last_reminder_date: str | None = None
_last_backup_date: str | None = None


def _run_once() -> None:
    global _last_reminder_date, _last_backup_date
    settings = get_settings()
    now = datetime.now(timezone.utc)
    today = now.strftime("%Y-%m-%d")

    db = SessionLocal()
    try:
        # Daily backup at configured UTC hour
        if now.hour == settings.backup_hour_utc and _last_backup_date != today:
            from app.services import backups as backups_service

            try:
                backups_service.create_backup(db, actor=None)
                _last_backup_date = today
                logger.info("Scheduled backup completed")
            except Exception:  # noqa: BLE001
                logger.exception("Scheduled backup failed")

        # Urgent reminder once per day (same hour window as backup+1 as default, or midday)
        reminder_hour = (settings.backup_hour_utc + settings.urgent_reminder_hours) % 24
        if now.hour == reminder_hour and _last_reminder_date != today:
            from app.services import push as push_service

            try:
                sent = push_service.remind_open_urgent(db)
                _last_reminder_date = today
                logger.info("Urgent reminder sent=%s", sent)
            except Exception:  # noqa: BLE001
                logger.exception("Urgent reminder failed")
    finally:
        db.close()


def _loop() -> None:
    # Initial delay so DB migrations finish
    time.sleep(20)
    while not _stop.is_set():
        try:
            _run_once()
        except Exception:  # noqa: BLE001
            logger.exception("Scheduler tick failed")
        _stop.wait(60)


def start_scheduler() -> None:
    global _thread
    if _thread and _thread.is_alive():
        return
    _stop.clear()
    _thread = threading.Thread(target=_loop, name="einkauf-scheduler", daemon=True)
    _thread.start()


def stop_scheduler() -> None:
    _stop.set()
