from __future__ import annotations

from fastapi import HTTPException
from sqlalchemy.orm import Session

from app.models.entities import Profile, ProfileRole
from app.services import auth as auth_service


def assert_guest_may_shop(db: Session, profile: Profile) -> None:
    if profile.role != ProfileRole.guest:
        return
    meta = auth_service.get_or_create_meta(db)
    if not meta.guest_can_shop:
        raise HTTPException(status_code=403, detail="Gast darf keinen Einkaufsmodus starten.")


def assert_guest_may_add(db: Session, profile: Profile) -> None:
    if profile.role != ProfileRole.guest:
        return
    meta = auth_service.get_or_create_meta(db)
    if not meta.guest_can_add:
        raise HTTPException(status_code=403, detail="Gast darf keine Artikel hinzufügen.")
