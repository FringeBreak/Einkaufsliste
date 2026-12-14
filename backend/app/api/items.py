from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.api.deps import get_current_profile
from app.core.db import get_db
from app.models.entities import ItemStatus, Profile
from app.schemas.common import ItemCreateIn, ItemOut, ItemUpdateIn
from app.services import items as items_service
from app.services import shopping as shopping_service

router = APIRouter(prefix="/api", tags=["items"])


@router.get("/home")
def home(
    db: Session = Depends(get_db),
    _: Profile = Depends(get_current_profile),
) -> dict:
    return shopping_service.home_with_presence(db)


@router.get("/items", response_model=list[ItemOut])
def list_items(
    store_id: int | None = Query(default=None),
    status: ItemStatus | None = Query(default=ItemStatus.open),
    db: Session = Depends(get_db),
    _: Profile = Depends(get_current_profile),
) -> list[ItemOut]:
    return [items_service.item_to_out(i) for i in items_service.list_items(db, store_id=store_id, status=status)]


@router.post("/items", response_model=ItemOut, status_code=201)
def create_item(
    payload: ItemCreateIn,
    db: Session = Depends(get_db),
    profile: Profile = Depends(get_current_profile),
) -> ItemOut:
    item = items_service.create_item(db, payload, profile)
    return items_service.item_to_out(item)


@router.patch("/items/{item_id}", response_model=ItemOut)
def update_item(
    item_id: int,
    payload: ItemUpdateIn,
    db: Session = Depends(get_db),
    _: Profile = Depends(get_current_profile),
) -> ItemOut:
    return items_service.item_to_out(items_service.update_item(db, item_id, payload))


@router.post("/items/{item_id}/purchase", response_model=ItemOut)
def purchase_item(
    item_id: int,
    db: Session = Depends(get_db),
    profile: Profile = Depends(get_current_profile),
) -> ItemOut:
    return items_service.item_to_out(items_service.mark_purchased(db, item_id, profile))


@router.post("/items/{item_id}/archive", response_model=ItemOut)
def archive_item(
    item_id: int,
    db: Session = Depends(get_db),
    _: Profile = Depends(get_current_profile),
) -> ItemOut:
    return items_service.item_to_out(items_service.archive_item(db, item_id))


@router.delete("/items/{item_id}", status_code=204)
def delete_item(
    item_id: int,
    db: Session = Depends(get_db),
    _: Profile = Depends(get_current_profile),
) -> None:
    items_service.soft_delete_item(db, item_id)
