from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.api.deps import get_current_profile
from app.core.db import get_db
from app.models.entities import Profile
from app.schemas.phase2 import (
    ItemOutV2,
    PurchaseIn,
    ShoppingModeOut,
    ShoppingPresenceOut,
    ShoppingStartIn,
)
from app.services import shopping as shopping_service

router = APIRouter(prefix="/api/shopping", tags=["shopping"])


@router.get("/presence", response_model=list[ShoppingPresenceOut])
def presence(
    db: Session = Depends(get_db),
    _: Profile = Depends(get_current_profile),
) -> list[ShoppingPresenceOut]:
    return shopping_service.active_presence(db)


@router.post("/start")
def start(
    payload: ShoppingStartIn,
    db: Session = Depends(get_db),
    profile: Profile = Depends(get_current_profile),
) -> dict:
    session = shopping_service.start_shopping(
        db, profile, payload.store_id, quiet=bool(payload.quiet)
    )
    return {"session_id": session.id, "store_id": session.store_id}


@router.post("/{session_id}/heartbeat")
def heartbeat(
    session_id: int,
    db: Session = Depends(get_db),
    profile: Profile = Depends(get_current_profile),
) -> dict:
    session = shopping_service.heartbeat(db, profile, session_id)
    return {"session_id": session.id, "last_seen_at": session.last_seen_at.isoformat()}


@router.post("/end")
def end(
    session_id: int | None = Query(default=None),
    db: Session = Depends(get_db),
    profile: Profile = Depends(get_current_profile),
) -> dict:
    shopping_service.end_shopping(db, profile, session_id)
    return {"status": "ok"}


@router.get("/stores/{store_id}", response_model=ShoppingModeOut)
def mode(
    store_id: int,
    db: Session = Depends(get_db),
    profile: Profile = Depends(get_current_profile),
) -> ShoppingModeOut:
    return shopping_service.shopping_mode(db, profile, store_id)


@router.post("/items/{item_id}/purchase", response_model=ItemOutV2)
def purchase(
    item_id: int,
    payload: PurchaseIn | None = None,
    db: Session = Depends(get_db),
    profile: Profile = Depends(get_current_profile),
) -> ItemOutV2:
    price = payload.price if payload else None
    item = shopping_service.purchase_with_price(db, item_id, profile, price)
    return shopping_service.item_to_out_v2(item)


@router.post("/items/{item_id}/not-found", response_model=ItemOutV2)
def not_found(
    item_id: int,
    db: Session = Depends(get_db),
    profile: Profile = Depends(get_current_profile),
) -> ItemOutV2:
    item = shopping_service.mark_not_found(db, item_id, profile)
    return shopping_service.item_to_out_v2(item)
