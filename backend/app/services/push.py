from __future__ import annotations

import json
import logging
from datetime import datetime, time
from typing import Any, Optional

from fastapi import HTTPException
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.security import utcnow
from app.models.entities import NotificationPrefs, Profile, PushSubscription
from app.schemas.phase5 import NotificationPrefsIn, NotificationPrefsOut, PushSubscribeIn
from app.services import auth as auth_service

logger = logging.getLogger(__name__)


def get_or_create_prefs(db: Session, profile_id: int) -> NotificationPrefs:
    prefs = db.scalar(select(NotificationPrefs).where(NotificationPrefs.profile_id == profile_id))
    if prefs is None:
        prefs = NotificationPrefs(profile_id=profile_id)
        db.add(prefs)
        db.commit()
        db.refresh(prefs)
    return prefs


def prefs_out(db: Session, profile: Profile) -> NotificationPrefsOut:
    settings = get_settings()
    prefs = get_or_create_prefs(db, profile.id)
    count = db.scalar(
        select(func.count()).select_from(PushSubscription).where(PushSubscription.profile_id == profile.id)
    )
    return NotificationPrefsOut(
        push_enabled=prefs.push_enabled,
        notify_urgent=prefs.notify_urgent,
        notify_shopping_start=prefs.notify_shopping_start,
        notify_urgent_reminder=prefs.notify_urgent_reminder,
        quiet_start=prefs.quiet_start,
        quiet_end=prefs.quiet_end,
        push_configured=settings.push_configured,
        subscription_count=int(count or 0),
    )


def update_prefs(db: Session, profile: Profile, data: NotificationPrefsIn) -> NotificationPrefsOut:
    prefs = get_or_create_prefs(db, profile.id)
    prefs.push_enabled = data.push_enabled
    prefs.notify_urgent = data.notify_urgent
    prefs.notify_shopping_start = data.notify_shopping_start
    prefs.notify_urgent_reminder = data.notify_urgent_reminder
    prefs.quiet_start = _normalize_hhmm(data.quiet_start)
    prefs.quiet_end = _normalize_hhmm(data.quiet_end)
    db.commit()
    return prefs_out(db, profile)


def _normalize_hhmm(value: Optional[str]) -> Optional[str]:
    if not value:
        return None
    value = value.strip()
    if not value:
        return None
    parts = value.split(":")
    if len(parts) != 2:
        raise HTTPException(status_code=400, detail="Ruhezeit als HH:MM angeben.")
    try:
        h, m = int(parts[0]), int(parts[1])
    except ValueError as exc:
        raise HTTPException(status_code=400, detail="Ruhezeit als HH:MM angeben.") from exc
    if not (0 <= h <= 23 and 0 <= m <= 59):
        raise HTTPException(status_code=400, detail="Ruhezeit ungültig.")
    return f"{h:02d}:{m:02d}"


def in_quiet_hours(prefs: NotificationPrefs, now: Optional[datetime] = None) -> bool:
    if not prefs.quiet_start or not prefs.quiet_end:
        return False
    now = now or utcnow()
    # Interpret as local wall clock in UTC container — documented as UTC-ish; good enough for V1
    sh, sm = map(int, prefs.quiet_start.split(":"))
    eh, em = map(int, prefs.quiet_end.split(":"))
    start = time(sh, sm)
    end = time(eh, em)
    current = now.timetz().replace(tzinfo=None) if now.tzinfo else now.time()
    current = time(current.hour, current.minute)
    if start <= end:
        return start <= current < end
    # wraps midnight
    return current >= start or current < end


def subscribe(db: Session, profile: Profile, data: PushSubscribeIn, user_agent: str | None) -> dict:
    settings = get_settings()
    if not settings.push_configured:
        raise HTTPException(status_code=503, detail="Push ist nicht konfiguriert (VAPID-Schlüssel fehlen).")

    existing = db.scalar(select(PushSubscription).where(PushSubscription.endpoint == data.endpoint))
    if existing:
        existing.profile_id = profile.id
        existing.p256dh = data.keys.p256dh
        existing.auth = data.keys.auth
        existing.user_agent = (user_agent or "")[:255] or None
        existing.last_seen_at = utcnow()
    else:
        db.add(
            PushSubscription(
                profile_id=profile.id,
                endpoint=data.endpoint,
                p256dh=data.keys.p256dh,
                auth=data.keys.auth,
                user_agent=(user_agent or "")[:255] or None,
            )
        )
    prefs = get_or_create_prefs(db, profile.id)
    prefs.push_enabled = True
    db.commit()
    return {"status": "ok"}


def unsubscribe(db: Session, profile: Profile, endpoint: str | None = None) -> dict:
    q = select(PushSubscription).where(PushSubscription.profile_id == profile.id)
    if endpoint:
        q = q.where(PushSubscription.endpoint == endpoint)
    for row in db.scalars(q):
        db.delete(row)
    db.commit()
    return {"status": "ok"}


def _send_one(sub: PushSubscription, payload: dict[str, Any]) -> bool:
    settings = get_settings()
    if not settings.push_configured:
        return False
    try:
        from pywebpush import webpush
    except ImportError:
        logger.warning("pywebpush nicht installiert")
        return False

    try:
        webpush(
            subscription_info={
                "endpoint": sub.endpoint,
                "keys": {"p256dh": sub.p256dh, "auth": sub.auth},
            },
            data=json.dumps(payload, ensure_ascii=False),
            vapid_private_key=settings.vapid_private_key,
            vapid_claims={"sub": settings.vapid_subject},
        )
        return True
    except Exception as exc:  # noqa: BLE001
        # Gone subscriptions
        msg = str(exc)
        if "410" in msg or "404" in msg or getattr(exc, "response", None) is not None:
            status = getattr(getattr(exc, "response", None), "status_code", None)
            if status in (404, 410):
                return False
        logger.info("Push fehlgeschlagen: %s", msg)
        return False


def notify_profiles(
    db: Session,
    *,
    title: str,
    body: str,
    event: str,
    exclude_profile_id: int | None = None,
    url: str = "/",
) -> int:
    """Send push to opted-in profiles for a given event type."""
    settings = get_settings()
    if not settings.push_configured:
        return 0

    prefs_rows = list(db.scalars(select(NotificationPrefs).where(NotificationPrefs.push_enabled.is_(True))))
    sent = 0
    dead: list[PushSubscription] = []

    for prefs in prefs_rows:
        if exclude_profile_id is not None and prefs.profile_id == exclude_profile_id:
            continue
        if event == "urgent" and not prefs.notify_urgent:
            continue
        if event == "shopping_start" and not prefs.notify_shopping_start:
            continue
        if event == "urgent_reminder" and not prefs.notify_urgent_reminder:
            continue
        if in_quiet_hours(prefs):
            continue

        subs = list(
            db.scalars(select(PushSubscription).where(PushSubscription.profile_id == prefs.profile_id))
        )
        for sub in subs:
            ok = _send_one(
                sub,
                {"title": title, "body": body, "url": url, "event": event},
            )
            if ok:
                sent += 1
            else:
                # mark for cleanup on hard failure — only delete if gone
                dead.append(sub)

    # Best-effort: remove clearly dead endpoints after send attempt failures with 410
    # (handled inside _send_one return False — we don't auto-delete all failures)
    if sent:
        meta = auth_service.get_or_create_meta(db)
        meta.last_push_at = utcnow()
        db.commit()
    return sent


def notify_urgent_item(db: Session, *, item_name: str, store_name: str, actor_id: int | None) -> int:
    return notify_profiles(
        db,
        title="Dringend auf der Liste",
        body=f"„{item_name}“ ({store_name})",
        event="urgent",
        exclude_profile_id=actor_id,
        url="/",
    )


def notify_shopping_started(db: Session, *, profile_name: str, store_name: str, actor_id: int) -> int:
    return notify_profiles(
        db,
        title="Einkauf gestartet",
        body=f"{profile_name} ist bei {store_name}",
        event="shopping_start",
        exclude_profile_id=actor_id,
        url="/",
    )


def remind_open_urgent(db: Session) -> int:
    from app.models.entities import ItemStatus, ShoppingItem, Store, Urgency

    items = list(
        db.scalars(
            select(ShoppingItem).where(
                ShoppingItem.deleted_at.is_(None),
                ShoppingItem.status.in_([ItemStatus.open, ItemStatus.not_found]),
                ShoppingItem.urgency == Urgency.urgent,
            )
        )
    )
    if not items:
        return 0
    store_ids = {i.store_id for i in items}
    stores = {
        s.id: s.name
        for s in db.scalars(select(Store).where(Store.id.in_(store_ids))).all()
    }
    names = ", ".join(f"{i.name}" for i in items[:5])
    extra = f" (+{len(items) - 5})" if len(items) > 5 else ""
    return notify_profiles(
        db,
        title=f"{len(items)} dringende Artikel offen",
        body=names + extra,
        event="urgent_reminder",
        url="/",
    )


def push_status(db: Session) -> dict:
    settings = get_settings()
    count = db.scalar(select(func.count()).select_from(PushSubscription)) or 0
    meta = auth_service.get_or_create_meta(db)
    return {
        "configured": settings.push_configured,
        "public_key": settings.vapid_public_key or None,
        "subscription_count": int(count),
        "last_push_at": meta.last_push_at,
    }


def send_test(db: Session, profile: Profile) -> dict:
    prefs = get_or_create_prefs(db, profile.id)
    if not prefs.push_enabled:
        raise HTTPException(status_code=400, detail="Push ist für dieses Profil nicht aktiviert.")
    subs = list(db.scalars(select(PushSubscription).where(PushSubscription.profile_id == profile.id)))
    if not subs:
        raise HTTPException(status_code=400, detail="Keine Push-Anmeldung für dieses Gerät.")
    sent = 0
    for sub in subs:
        if _send_one(sub, {"title": "Einkaufsliste", "body": "Testbenachrichtigung", "url": "/", "event": "test"}):
            sent += 1
    if sent:
        meta = auth_service.get_or_create_meta(db)
        meta.last_push_at = utcnow()
        db.commit()
    return {"sent": sent}
