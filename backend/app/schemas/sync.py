from datetime import datetime
from decimal import Decimal
from typing import Any, Literal, Optional
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field

from app.models.entities import ItemStatus, ProfileRole, Unit, Urgency


EntityType = Literal["item", "store", "category", "profile", "product"]
MutationOp = Literal["upsert", "delete", "purchase", "not_found", "archive"]


class SyncProfileOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    sync_uuid: UUID
    name: str
    role: ProfileRole
    theme_pack: str = "frischmarkt"
    is_active: bool
    version: int
    updated_at: datetime
    deleted_at: Optional[datetime] = None


class SyncStoreOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    sync_uuid: UUID
    name: str
    logo_key: Optional[str] = None
    logo_url: Optional[str] = None
    sort_order: int
    is_active: bool
    version: int
    updated_at: datetime
    deleted_at: Optional[datetime] = None


class SyncCategoryOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    sync_uuid: UUID
    name: str
    sort_order: int
    is_active: bool
    version: int
    updated_at: datetime
    deleted_at: Optional[datetime] = None


class SyncProductOut(BaseModel):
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
    version: int
    updated_at: datetime
    deleted_at: Optional[datetime] = None


class SyncItemOut(BaseModel):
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
    category_id: Optional[int] = None
    product_id: Optional[int] = None
    requester_id: Optional[int] = None
    buyer_id: Optional[int] = None
    price: Optional[Decimal] = None
    not_found_at: Optional[datetime] = None
    purchased_at: Optional[datetime] = None
    archived_at: Optional[datetime] = None
    version: int
    updated_at: datetime
    deleted_at: Optional[datetime] = None
    created_at: datetime
    store_name: Optional[str] = None
    category_name: Optional[str] = None
    requester_name: Optional[str] = None
    buyer_name: Optional[str] = None


class SyncPullOut(BaseModel):
    server_time: datetime
    since: Optional[datetime] = None
    conflict_policy: str = "last_write_wins_updated_at"
    stores: list[SyncStoreOut]
    categories: list[SyncCategoryOut]
    profiles: list[SyncProfileOut]
    products: list[SyncProductOut]
    items: list[SyncItemOut]


class MutationPayload(BaseModel):
    """Flexible payload; fields depend on entity_type / op."""

    name: Optional[str] = None
    quantity: Optional[str] = None
    unit: Optional[Unit] = None
    urgency: Optional[Urgency] = None
    status: Optional[ItemStatus] = None
    notes: Optional[str] = None
    store_id: Optional[int] = None
    store_sync_uuid: Optional[UUID] = None
    category_id: Optional[int] = None
    category_sync_uuid: Optional[UUID] = None
    product_id: Optional[int] = None
    price: Optional[Decimal] = None
    sort_order: Optional[int] = None
    is_active: Optional[bool] = None
    default_unit: Optional[Unit] = None
    preferred_store_id: Optional[int] = None
    barcode: Optional[str] = None
    requester_id: Optional[int] = None
    buyer_id: Optional[int] = None


class SyncMutationIn(BaseModel):
    client_mutation_id: UUID
    entity_type: EntityType
    op: MutationOp
    sync_uuid: UUID
    base_version: int = 0
    client_updated_at: datetime
    payload: MutationPayload = Field(default_factory=MutationPayload)


class SyncPushIn(BaseModel):
    mutations: list[SyncMutationIn] = Field(default_factory=list, max_length=500)


class SyncMutationResult(BaseModel):
    client_mutation_id: UUID
    status: Literal["applied", "duplicate", "conflict", "error"]
    reason: Optional[str] = None
    entity_type: EntityType
    sync_uuid: UUID
    version: Optional[int] = None
    entity: Optional[dict[str, Any]] = None


class SyncPushOut(BaseModel):
    server_time: datetime
    conflict_policy: str = "last_write_wins_updated_at"
    results: list[SyncMutationResult]
