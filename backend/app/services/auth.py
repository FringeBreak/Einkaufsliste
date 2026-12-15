from __future__ import annotations

from datetime import datetime, timezone

from fastapi import HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.security import (
    generate_session_token,
    hash_pin,
    lockout_until,
    session_expiry,
    utcnow,
    verify_pin,
)
from app.models.entities import AppMeta, Profile, ProfileRole, SessionToken
from app.schemas.common import ProfileOut


def _as_aware(dt: datetime) -> datetime:
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt


def get_or_create_meta(db: Session) -> AppMeta:
    meta = db.scalar(select(AppMeta).limit(1))
    if meta is None:
        meta = AppMeta(setup_completed=False)
        db.add(meta)
        db.commit()
        db.refresh(meta)
    return meta


def setup_completed(db: Session) -> bool:
    return get_or_create_meta(db).setup_completed


# Canonical packs + legacy aliases (normalized on write/read).
CANONICAL_THEME_PACKS = {"frischmarkt", "ladenlicht", "familienkueche"}
LEGACY_THEME_PACKS = {
    "kuehlregal": "ladenlicht",
    "familienzettel": "familienkueche",
}
VALID_THEME_PACKS = CANONICAL_THEME_PACKS | set(LEGACY_THEME_PACKS.keys())


def normalize_theme_pack(theme_pack: str | None) -> str:
    pack = (theme_pack or "").strip().lower() or "frischmarkt"
    return LEGACY_THEME_PACKS.get(pack, pack)


def profile_to_out(profile: Profile) -> ProfileOut:
    raw = getattr(profile, "theme_pack", None) or "frischmarkt"
    return ProfileOut(
        id=profile.id,
        sync_uuid=profile.sync_uuid,
        name=profile.name,
        role=profile.role,
        theme_pack=normalize_theme_pack(raw),
        is_active=profile.is_active,
        requires_pin=profile.role != ProfileRole.guest and bool(profile.pin_hash),
        locked_until=profile.locked_until,
    )


def set_theme_pack(db: Session, profile: Profile, theme_pack: str) -> Profile:
    pack = normalize_theme_pack(theme_pack)
    if pack not in CANONICAL_THEME_PACKS:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Unbekanntes Theme. Erlaubt: frischmarkt, ladenlicht, familienkueche.",
        )
    profile.theme_pack = pack
    profile.version += 1
    db.commit()
    db.refresh(profile)
    return profile


def create_admin_setup(db: Session, admin_name: str, pin: str) -> Profile:
    meta = get_or_create_meta(db)
    if meta.setup_completed:
        raise HTTPException(status_code=400, detail="Einrichtung bereits abgeschlossen.")

    existing_admin = db.scalar(select(Profile).where(Profile.role == ProfileRole.admin))
    if existing_admin:
        raise HTTPException(status_code=400, detail="Administrator existiert bereits.")

    admin = Profile(
        name=admin_name.strip(),
        pin_hash=hash_pin(pin),
        role=ProfileRole.admin,
    )
    guest = Profile(
        name="Gast",
        pin_hash=None,
        role=ProfileRole.guest,
    )
    db.add(admin)
    db.add(guest)
    meta.setup_completed = True
    meta.setup_completed_at = utcnow()
    db.commit()
    db.refresh(admin)
    return admin


def list_active_profiles(db: Session) -> list[Profile]:
    return list(
        db.scalars(
            select(Profile)
            .where(Profile.is_active.is_(True), Profile.deleted_at.is_(None))
            .order_by(Profile.role.asc(), Profile.name.asc())
        )
    )


def login(db: Session, profile_id: int, pin: str | None) -> tuple[Profile, str]:
    profile = db.get(Profile, profile_id)
    if profile is None or not profile.is_active or profile.deleted_at is not None:
        raise HTTPException(status_code=404, detail="Profil nicht gefunden.")

    now = utcnow()
    if profile.locked_until and _as_aware(profile.locked_until) > now:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Profil vorübergehend gesperrt. Bitte später erneut versuchen.",
        )

    settings = get_settings()

    if profile.role == ProfileRole.guest:
        token = _create_session(db, profile)
        return profile, token

    if not pin or not profile.pin_hash:
        raise HTTPException(status_code=400, detail="PIN erforderlich.")

    if not verify_pin(profile.pin_hash, pin):
        profile.failed_attempts += 1
        if profile.failed_attempts >= settings.max_failed_pin_attempts:
            profile.locked_until = lockout_until()
            profile.failed_attempts = 0
            db.commit()
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail="Zu viele Fehlversuche. Profil gesperrt.",
            )
        db.commit()
        raise HTTPException(status_code=401, detail="PIN falsch.")

    profile.failed_attempts = 0
    profile.locked_until = None
    token = _create_session(db, profile)
    db.commit()
    return profile, token


def _create_session(db: Session, profile: Profile) -> str:
    token = generate_session_token()
    session = SessionToken(
        token=token,
        profile_id=profile.id,
        expires_at=session_expiry(),
    )
    db.add(session)
    db.commit()
    return token


def get_profile_by_token(db: Session, token: str | None) -> Profile | None:
    if not token:
        return None
    row = db.scalar(
        select(SessionToken).where(
            SessionToken.token == token,
            SessionToken.revoked_at.is_(None),
        )
    )
    if row is None:
        return None
    if _as_aware(row.expires_at) <= utcnow():
        return None
    profile = db.get(Profile, row.profile_id)
    if profile is None or not profile.is_active or profile.deleted_at is not None:
        return None
    return profile


def logout(db: Session, token: str | None) -> None:
    if not token:
        return
    row = db.scalar(select(SessionToken).where(SessionToken.token == token))
    if row and row.revoked_at is None:
        row.revoked_at = utcnow()
        db.commit()
