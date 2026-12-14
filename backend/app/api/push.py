from fastapi import APIRouter, Depends, Header, Query, Request
from sqlalchemy.orm import Session

from app.api.deps import get_current_profile
from app.core.config import get_settings
from app.core.db import get_db
from app.models.entities import Profile
from app.schemas.phase5 import (
    NotificationPrefsIn,
    NotificationPrefsOut,
    PushStatusOut,
    PushSubscribeIn,
)
from app.services import push as push_service

router = APIRouter(prefix="/api/push", tags=["push"])


@router.get("/status", response_model=PushStatusOut)
def status(
    db: Session = Depends(get_db),
    _: Profile = Depends(get_current_profile),
) -> PushStatusOut:
    data = push_service.push_status(db)
    return PushStatusOut(**data)


@router.get("/vapid-public-key")
def vapid_public_key(_: Profile = Depends(get_current_profile)) -> dict:
    settings = get_settings()
    return {
        "configured": settings.push_configured,
        "public_key": settings.vapid_public_key or None,
    }


@router.get("/prefs", response_model=NotificationPrefsOut)
def get_prefs(
    db: Session = Depends(get_db),
    profile: Profile = Depends(get_current_profile),
) -> NotificationPrefsOut:
    return push_service.prefs_out(db, profile)


@router.put("/prefs", response_model=NotificationPrefsOut)
def put_prefs(
    payload: NotificationPrefsIn,
    db: Session = Depends(get_db),
    profile: Profile = Depends(get_current_profile),
) -> NotificationPrefsOut:
    return push_service.update_prefs(db, profile, payload)


@router.post("/subscribe")
def subscribe(
    payload: PushSubscribeIn,
    request: Request,
    db: Session = Depends(get_db),
    profile: Profile = Depends(get_current_profile),
    user_agent: str | None = Header(default=None),
) -> dict:
    return push_service.subscribe(db, profile, payload, user_agent or request.headers.get("user-agent"))


@router.delete("/subscribe")
def unsubscribe(
    db: Session = Depends(get_db),
    profile: Profile = Depends(get_current_profile),
    endpoint: str | None = Query(default=None),
) -> dict:
    return push_service.unsubscribe(db, profile, endpoint)


@router.post("/test")
def test_push(
    db: Session = Depends(get_db),
    profile: Profile = Depends(get_current_profile),
) -> dict:
    return push_service.send_test(db, profile)
