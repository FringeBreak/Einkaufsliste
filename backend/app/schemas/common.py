from datetime import datetime
from typing import Optional
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field

from app.models.entities import ItemStatus, ProfileRole, Unit, Urgency


class ProfileOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    sync_uuid: UUID
    name: str
    role: ProfileRole
    theme_pack: str = "frischmarkt"
    is_active: bool
    requires_pin: bool = False
    locked_until: Optional[datetime] = None


class SetupStatusOut(BaseModel):
    setup_completed: bool


class SetupIn(BaseModel):
    admin_name: str = Field(min_length=1, max_length=80)
    pin: str = Field(min_length=4, max_length=12, pattern=r"^\d+$")


class LoginIn(BaseModel):
    profile_id: int
    pin: Optional[str] = Field(default=None, max_length=12)


class MeOut(BaseModel):
    profile: ProfileOut


class StoreSummaryOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    sync_uuid: UUID
    name: str
    logo_key: Optional[str] = None
    logo_url: Optional[str] = None
    sort_order: int
    open_count: int = 0
    urgent_count: int = 0
    is_active: bool = True


class ProfileBrief(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    name: str
    role: ProfileRole


class ItemOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    sync_uuid: UUID
    name: str
    quantity: str
    unit: Unit
    urgency: Urgency
    status: ItemStatus
    notes: Optional[str] = None
    store_id: int
    store_name: Optional[str] = None
    requester: Optional[ProfileBrief] = None
    buyer: Optional[ProfileBrief] = None
    purchased_at: Optional[datetime] = None
    archived_at: Optional[datetime] = None
    created_at: datetime
    updated_at: datetime
    version: int
    # Linked catalog product (when present) — used for list thumbnails / detail.
    product_id: Optional[int] = None
    image_url: Optional[str] = None


class ItemCreateIn(BaseModel):
    name: str = Field(min_length=1, max_length=200)
    quantity: str = Field(min_length=1, max_length=40)
    unit: Unit
    urgency: Urgency = Urgency.normal
    store_id: int
    category_id: Optional[int] = None
    product_id: Optional[int] = None
    notes: Optional[str] = Field(default=None, max_length=1000)


class ItemUpdateIn(BaseModel):
    name: Optional[str] = Field(default=None, min_length=1, max_length=200)
    quantity: Optional[str] = Field(default=None, min_length=1, max_length=40)
    unit: Optional[Unit] = None
    urgency: Optional[Urgency] = None
    store_id: Optional[int] = None
    category_id: Optional[int] = None
    notes: Optional[str] = Field(default=None, max_length=1000)


class HomeOut(BaseModel):
    urgent_items: list[ItemOut]
    upcoming_items: list[ItemOut]
    open_items: list[ItemOut] = []
    stores: list[StoreSummaryOut]
    online: bool = True
    sync_status: str = "synced"
    sync_message: str = "Offline-Sync bereit."


class HealthOut(BaseModel):
    status: str
    database: str
