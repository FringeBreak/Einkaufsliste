from fastapi import APIRouter, Depends
from fastapi.responses import FileResponse
from sqlalchemy.orm import Session

from app.api.admin import _guard
from app.api.deps import extract_token, get_current_profile
from app.core.db import get_db
from app.models.entities import Profile
from app.schemas.phase5 import BackupListOut, BackupRestoreIn
from app.services import backups as backups_service

router = APIRouter(prefix="/api/admin/backups", tags=["backups"])


@router.get("", response_model=BackupListOut)
def list_backups(
    db: Session = Depends(get_db),
    profile: Profile = Depends(get_current_profile),
    token: str | None = Depends(extract_token),
) -> BackupListOut:
    _guard(db, profile, token)
    return BackupListOut(**backups_service.list_backups(db))


@router.post("/create")
def create_backup(
    db: Session = Depends(get_db),
    profile: Profile = Depends(get_current_profile),
    token: str | None = Depends(extract_token),
) -> dict:
    _guard(db, profile, token)
    return backups_service.create_backup(db, actor=profile)


@router.get("/{filename}")
def download_backup(
    filename: str,
    db: Session = Depends(get_db),
    profile: Profile = Depends(get_current_profile),
    token: str | None = Depends(extract_token),
):
    _guard(db, profile, token)
    path = backups_service.resolve_backup_file(filename)
    return FileResponse(
        path,
        media_type="application/gzip",
        filename=path.name,
    )


@router.post("/restore")
def restore_backup(
    payload: BackupRestoreIn,
    db: Session = Depends(get_db),
    profile: Profile = Depends(get_current_profile),
    token: str | None = Depends(extract_token),
) -> dict:
    _guard(db, profile, token)
    return backups_service.restore_backup(db, profile, payload.filename, payload.confirm)
