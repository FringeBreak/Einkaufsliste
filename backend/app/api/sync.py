from datetime import datetime
from typing import Optional

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.api.deps import get_current_profile
from app.core.db import get_db
from app.models.entities import Profile
from app.schemas.sync import SyncPullOut, SyncPushIn, SyncPushOut
from app.services import sync as sync_service

router = APIRouter(prefix="/api/sync", tags=["sync"])


@router.get("/pull", response_model=SyncPullOut)
def sync_pull(
    since: Optional[datetime] = Query(default=None),
    db: Session = Depends(get_db),
    _: Profile = Depends(get_current_profile),
) -> SyncPullOut:
    """Pull entities changed since the given cursor (ISO timestamp)."""
    return sync_service.pull(db, since=since)


@router.post("/push", response_model=SyncPushOut)
def sync_push(
    payload: SyncPushIn,
    db: Session = Depends(get_db),
    profile: Profile = Depends(get_current_profile),
) -> SyncPushOut:
    """Push offline mutations. Conflict policy: last-write-wins by client_updated_at."""
    return sync_service.push(db, payload.mutations, profile)


@router.get("/status")
def sync_status(
    _: Profile = Depends(get_current_profile),
) -> dict:
    return {
        "enabled": True,
        "conflict_policy": "last_write_wins_updated_at",
        "version": "1.0.0",
        "message": "Bidirektionale Offline-Sync aktiv.",
    }
