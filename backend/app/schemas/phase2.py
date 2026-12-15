from datetime import datetime
from decimal import Decimal
from typing import Optional
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field

from app.models.entities import ProfileRole, Unit
from app.schemas.common import ItemOut, ProfileBrief, ProfileOut


class CategoryOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    sync_uuid: UUID
    name: str
    sort_order: int
    is_active: bool


class CategoryIn(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    sort_order: int = 0
    is_active: bool = True


class ProductOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    sync_uuid: UUID
    name: str
    default_unit: Unit
    category_id: Optional[int] = None
    preferred_store_id: Optional[int] = None
    barcode: Optional[str] = None
    notes: Optional[str] = None
    image_url: Optional[str] = None
    source: Optional[str] = None
    source_ref: Optional[str] = None
    is_active: bool
    category_name: Optional[str] = None
    preferred_store_name: Optional[str] = None


class ProductIn(BaseModel):
    name: str = Field(min_length=1, max_length=200)
    default_unit: Unit = Unit.stueck
    category_id: Optional[int] = None
    preferred_store_id: Optional[int] = None
    barcode: Optional[str] = Field(default=None, max_length=64)
    notes: Optional[str] = None
    image_url: Optional[str] = None
    source: Optional[str] = None
    source_ref: Optional[str] = None
    is_active: bool = True


class CatalogSuggestionOut(BaseModel):
    name: str
    barcode: str
    image_url: Optional[str] = None
    brand: Optional[str] = None
    source: str
    source_ref: Optional[str] = None
    default_unit: Unit = Unit.stueck


class BarcodeLookupOut(BaseModel):
    found: bool
    barcode: str
    product: Optional[ProductOut] = None
    suggestion: Optional[CatalogSuggestionOut] = None


class StoreAltOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    product_id: Optional[int] = None
    item_name: Optional[str] = None
    store_id: int
    priority: int


class StoreAltIn(BaseModel):
    product_id: Optional[int] = None
    item_name: Optional[str] = None
    store_id: int
    priority: int = 10


class PurchaseIn(BaseModel):
    price: Optional[Decimal] = Field(default=None, ge=0)


class ItemOutV2(ItemOut):
    category_id: Optional[int] = None
    category_name: Optional[str] = None
    price: Optional[Decimal] = None
    not_found_at: Optional[datetime] = None
    product_id: Optional[int] = None
    image_url: Optional[str] = None


class ShoppingPresenceOut(BaseModel):
    session_id: int
    profile: ProfileBrief
    store_id: int
    store_name: str
    started_at: datetime
    last_seen_at: datetime


class ShoppingStartIn(BaseModel):
    store_id: int
    # Skip push when presence is implied by the demand list (no „Einkauf starten“).
    quiet: bool = False


class ShoppingModeOut(BaseModel):
    store_id: int
    store_name: str
    session_id: int
    items: list[ItemOutV2]
    presence: list[ShoppingPresenceOut]
    categories: list[CategoryOut]


class AdminUnlockIn(BaseModel):
    pin: str = Field(min_length=4, max_length=12, pattern=r"^\d+$")


class AdminPinSetIn(BaseModel):
    pin: str = Field(min_length=4, max_length=12, pattern=r"^\d+$")
    pin_confirm: str = Field(min_length=4, max_length=12, pattern=r"^\d+$")


class AdminStatusOut(BaseModel):
    admin_unlocked: bool
    admin_pin_set: bool
    trash_retention_days: int
    guest_can_add: bool
    guest_can_shop: bool
    guest_can_see_prices: bool
    app_version: str
    database: str = "ok"
    push_configured: bool = False
    push_subscriptions: int = 0
    last_push_at: Optional[datetime] = None
    last_backup_at: Optional[datetime] = None
    backup_retention_days: int = 7


class GuestRightsIn(BaseModel):
    guest_can_add: bool
    guest_can_shop: bool
    guest_can_see_prices: bool


class ProfileAdminOut(ProfileOut):
    pass


class ProfileCreateIn(BaseModel):
    name: str = Field(min_length=1, max_length=80)
    role: ProfileRole = ProfileRole.user
    pin: Optional[str] = Field(default=None, min_length=4, max_length=12, pattern=r"^\d+$")


class ProfileUpdateIn(BaseModel):
    name: Optional[str] = Field(default=None, min_length=1, max_length=80)
    is_active: Optional[bool] = None
    role: Optional[ProfileRole] = None


class PinResetIn(BaseModel):
    pin: str = Field(min_length=4, max_length=12, pattern=r"^\d+$")


class StoreAdminIn(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    sort_order: int = 0
    is_active: bool = True
    logo_key: Optional[str] = Field(default=None, max_length=64)


class AuditOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    actor_id: Optional[int] = None
    action: str
    entity_type: str
    entity_id: Optional[str] = None
    detail: Optional[str] = None
    created_at: datetime


class ConfirmIn(BaseModel):
    confirm: bool = False


class CatalogImportStoreIn(BaseModel):
    retailer: str | None = None
    store_key: str | None = None
    enrich_photos: bool = True


class HomeOutV2(BaseModel):
    urgent_items: list[ItemOutV2]
    upcoming_items: list[ItemOutV2]
    open_items: list[ItemOutV2] = []
    stores: list
    online: bool = True
    sync_status: str = "online_only"
    sync_message: str = "Offline-Sync kommt in einer späteren Phase."
    presence: list[ShoppingPresenceOut] = []
