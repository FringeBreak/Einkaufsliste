from fastapi import APIRouter, Depends, File, UploadFile
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.api.deps import get_current_profile
from app.core.db import get_db
from app.models.entities import Profile
from app.schemas.phase2 import BarcodeLookupOut, ProductIn, ProductOut
from app.services import products as products_service

router = APIRouter(prefix="/api/products", tags=["products"])


class LinkBarcodeIn(BaseModel):
    barcode: str = Field(min_length=1, max_length=64)


@router.get("", response_model=list[ProductOut])
def list_products(
    store_id: int | None = None,
    category_id: int | None = None,
    q: str | None = None,
    limit: int = 80,
    db: Session = Depends(get_db),
    _: Profile = Depends(get_current_profile),
) -> list[ProductOut]:
    rows = products_service.list_active_products(
        db, store_id=store_id, category_id=category_id, q=q, limit=limit
    )
    return [products_service.product_to_out(p) for p in rows]


@router.get("/barcode/{barcode}", response_model=BarcodeLookupOut)
def lookup_barcode(
    barcode: str,
    db: Session = Depends(get_db),
    _: Profile = Depends(get_current_profile),
) -> BarcodeLookupOut:
    return products_service.lookup_barcode(db, barcode)


@router.post("", response_model=ProductOut, status_code=201)
def create_product(
    payload: ProductIn,
    db: Session = Depends(get_db),
    profile: Profile = Depends(get_current_profile),
) -> ProductOut:
    """Create a product (e.g. after unknown barcode scan). Admins and users may create."""
    product = products_service.create_or_update_with_barcode(db, profile, payload)
    return products_service.product_to_out(product)


@router.get("/{product_id}", response_model=ProductOut)
def get_product(
    product_id: int,
    db: Session = Depends(get_db),
    _: Profile = Depends(get_current_profile),
) -> ProductOut:
    product = products_service.get_product(db, product_id)
    return products_service.product_to_out(product)


@router.patch("/{product_id}", response_model=ProductOut)
def update_product(
    product_id: int,
    payload: ProductIn,
    db: Session = Depends(get_db),
    profile: Profile = Depends(get_current_profile),
) -> ProductOut:
    """Update catalog product from Katalog Pflege (not via list „Hinzufügen“)."""
    product = products_service.create_or_update_with_barcode(
        db, profile, payload, product_id=product_id
    )
    return products_service.product_to_out(product)


@router.post("/{product_id}/barcode", response_model=ProductOut)
def link_barcode(
    product_id: int,
    payload: LinkBarcodeIn,
    db: Session = Depends(get_db),
    profile: Profile = Depends(get_current_profile),
) -> ProductOut:
    product = products_service.link_barcode(db, profile, product_id, payload.barcode)
    return products_service.product_to_out(product)


@router.post("/{product_id}/image", response_model=ProductOut)
async def upload_product_image(
    product_id: int,
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
    profile: Profile = Depends(get_current_profile),
) -> ProductOut:
    product = products_service.save_product_image(db, profile, product_id, file)
    return products_service.product_to_out(product)
