from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.api.deps import get_current_profile
from app.core.db import get_db
from app.models.entities import Profile
from app.schemas.common import StoreSummaryOut
from app.services import items as items_service

router = APIRouter(prefix="/api/stores", tags=["stores"])


@router.get("", response_model=list[StoreSummaryOut])
def list_stores(
    db: Session = Depends(get_db),
    _: Profile = Depends(get_current_profile),
) -> list[StoreSummaryOut]:
    return items_service.store_summaries(db)
