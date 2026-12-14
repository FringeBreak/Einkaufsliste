"""initial schema

Revision ID: 001_initial
Revises:
Create Date: 2026-11-13

"""

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "001_initial"
down_revision: Union[str, None] = None
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    profile_role = postgresql.ENUM(
        "admin", "user", "guest", name="profile_role", create_type=False
    )
    item_unit = postgresql.ENUM(
        "stueck",
        "kg",
        "g",
        "l",
        "ml",
        "packung",
        "flasche",
        "dose",
        "beutel",
        "bund",
        "rolle",
        "paar",
        name="item_unit",
        create_type=False,
    )
    item_urgency = postgresql.ENUM(
        "urgent", "soon", "normal", name="item_urgency", create_type=False
    )
    item_status = postgresql.ENUM(
        "open", "purchased", "archived", name="item_status", create_type=False
    )

    bind = op.get_bind()
    for enum in (profile_role, item_unit, item_urgency, item_status):
        enum.create(bind, checkfirst=True)

    op.create_table(
        "app_meta",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("setup_completed", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("setup_completed_at", sa.DateTime(timezone=True), nullable=True),
    )

    op.create_table(
        "profiles",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("sync_uuid", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("version", sa.Integer(), nullable=False, server_default="1"),
        sa.Column("deleted_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("name", sa.String(80), nullable=False),
        sa.Column("pin_hash", sa.String(255), nullable=True),
        sa.Column("role", profile_role, nullable=False),
        sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column("failed_attempts", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("locked_until", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
    )
    op.create_index("ix_profiles_sync_uuid", "profiles", ["sync_uuid"], unique=True)

    op.create_table(
        "session_tokens",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("token", sa.String(128), nullable=False),
        sa.Column("profile_id", sa.Integer(), sa.ForeignKey("profiles.id"), nullable=False),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("revoked_at", sa.DateTime(timezone=True), nullable=True),
    )
    op.create_index("ix_session_tokens_token", "session_tokens", ["token"], unique=True)

    op.create_table(
        "stores",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("sync_uuid", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("version", sa.Integer(), nullable=False, server_default="1"),
        sa.Column("deleted_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("name", sa.String(120), nullable=False),
        sa.Column("sort_order", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.UniqueConstraint("name", name="uq_stores_name"),
    )
    op.create_index("ix_stores_sync_uuid", "stores", ["sync_uuid"], unique=True)

    op.create_table(
        "shopping_items",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("sync_uuid", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("version", sa.Integer(), nullable=False, server_default="1"),
        sa.Column("deleted_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("name", sa.String(200), nullable=False),
        sa.Column("quantity", sa.String(40), nullable=False),
        sa.Column("unit", item_unit, nullable=False),
        sa.Column("urgency", item_urgency, nullable=False),
        sa.Column("status", item_status, nullable=False),
        sa.Column("notes", sa.Text(), nullable=True),
        sa.Column("store_id", sa.Integer(), sa.ForeignKey("stores.id"), nullable=False),
        sa.Column("requester_id", sa.Integer(), sa.ForeignKey("profiles.id"), nullable=True),
        sa.Column("buyer_id", sa.Integer(), sa.ForeignKey("profiles.id"), nullable=True),
        sa.Column("purchased_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("archived_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
    )
    op.create_index("ix_shopping_items_sync_uuid", "shopping_items", ["sync_uuid"], unique=True)
    op.create_index("ix_shopping_items_store_id", "shopping_items", ["store_id"])


def downgrade() -> None:
    op.drop_table("shopping_items")
    op.drop_table("stores")
    op.drop_table("session_tokens")
    op.drop_table("profiles")
    op.drop_table("app_meta")
    for name in ("item_status", "item_urgency", "item_unit", "profile_role"):
        postgresql.ENUM(name=name).drop(op.get_bind(), checkfirst=True)
