from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.core.db import get_db
from app.schemas.common import ProfileOut, SetupIn, SetupStatusOut
from app.services import auth as auth_service

router = APIRouter(prefix="/api/setup", tags=["setup"])


@router.get("/status", response_model=SetupStatusOut)
def setup_status(db: Session = Depends(get_db)) -> SetupStatusOut:
    return SetupStatusOut(setup_completed=auth_service.setup_completed(db))


@router.post("", response_model=ProfileOut)
def complete_setup(payload: SetupIn, db: Session = Depends(get_db)) -> ProfileOut:
    admin = auth_service.create_admin_setup(db, payload.admin_name, payload.pin)
    return auth_service.profile_to_out(admin)
