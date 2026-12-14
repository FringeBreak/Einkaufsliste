from fastapi import APIRouter, Depends, Response
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.api.deps import extract_token, get_current_profile
from app.core.config import get_settings
from app.core.db import get_db
from app.models.entities import Profile
from app.schemas.common import LoginIn, MeOut, ProfileOut
from app.services import auth as auth_service

router = APIRouter(prefix="/api/auth", tags=["auth"])


class ThemePackIn(BaseModel):
    theme_pack: str = Field(min_length=3, max_length=40)


@router.get("/profiles", response_model=list[ProfileOut])
def profiles(db: Session = Depends(get_db)) -> list[ProfileOut]:
    if not auth_service.setup_completed(db):
        return []
    return [auth_service.profile_to_out(p) for p in auth_service.list_active_profiles(db)]


@router.post("/login", response_model=MeOut)
def login(payload: LoginIn, response: Response, db: Session = Depends(get_db)) -> MeOut:
    profile, token = auth_service.login(db, payload.profile_id, payload.pin)
    settings = get_settings()
    response.set_cookie(
        key=settings.cookie_name,
        value=token,
        httponly=True,
        secure=settings.cookie_secure,
        samesite=settings.cookie_samesite,
        max_age=settings.session_hours * 3600,
        path="/",
    )
    return MeOut(profile=auth_service.profile_to_out(profile))


@router.post("/logout")
def logout(
    response: Response,
    db: Session = Depends(get_db),
    token: str | None = Depends(extract_token),
) -> dict[str, str]:
    auth_service.logout(db, token)
    settings = get_settings()
    response.delete_cookie(settings.cookie_name, path="/")
    return {"status": "ok"}


@router.get("/me", response_model=MeOut)
def me(profile: Profile = Depends(get_current_profile)) -> MeOut:
    return MeOut(profile=auth_service.profile_to_out(profile))


@router.put("/me/theme", response_model=MeOut)
def update_theme(
    payload: ThemePackIn,
    db: Session = Depends(get_db),
    profile: Profile = Depends(get_current_profile),
) -> MeOut:
    updated = auth_service.set_theme_pack(db, profile, payload.theme_pack)
    return MeOut(profile=auth_service.profile_to_out(updated))
