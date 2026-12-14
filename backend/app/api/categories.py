from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.api.deps import get_current_profile
from app.core.db import get_db
from app.models.entities import Profile
from app.schemas.phase2 import CategoryOut
from app.services import admin as admin_service

router = APIRouter(prefix="/api/categories", tags=["categories"])


@router.get("", response_model=list[CategoryOut])
def list_categories(
    db: Session = Depends(get_db),
    _: Profile = Depends(get_current_profile),
) -> list[CategoryOut]:
    return [CategoryOut.model_validate(c) for c in admin_service.list_categories(db)]
