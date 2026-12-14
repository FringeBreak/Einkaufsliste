"""phase 2 shopping mode and admin

Revision ID: 002_phase2
Revises: 001_initial
Create Date: 2026-11-13

"""

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "002_phase2"
down_revision: Union[str, None] = "001_initial"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    # Extend item_status enum
    op.execute("ALTER TYPE item_status ADD VALUE IF NOT EXISTS 'not_found'")

    op.add_column(
        "app_meta",
        sa.Column("admin_pin_hash", sa.String(255), nullable=True),
    )
    op.add_column(
        "app_meta",
        sa.Column("trash_retention_days", sa.Integer(), server_default="30", nullable=False),
    )
    op.add_column(
        "app_meta",
        sa.Column("guest_can_add", sa.Boolean(), server_default=sa.true(), nullable=False),
    )
    op.add_column(
        "app_meta",
        sa.Column("guest_can_shop", sa.Boolean(), server_default=sa.true(), nullable=False),
    )
    op.add_column(
        "app_meta",
        sa.Column("guest_can_see_prices", sa.Boolean(), server_default=sa.false(), nullable=False),
    )
    op.add_column(
        "app_meta",
        sa.Column("app_version", sa.String(32), server_default="2.0.0", nullable=False),
    )

    op.add_column(
        "session_tokens",
        sa.Column("admin_unlocked_until", sa.DateTime(timezone=True), nullable=True),
    )

    op.create_table(
        "categories",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("sync_uuid", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("version", sa.Integer(), nullable=False, server_default="1"),
        sa.Column("deleted_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("name", sa.String(120), nullable=False),
        sa.Column("sort_order", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.UniqueConstraint("name", name="uq_categories_name"),
    )
    op.create_index("ix_categories_sync_uuid", "categories", ["sync_uuid"], unique=True)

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

    op.create_table(
        "products",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("sync_uuid", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("version", sa.Integer(), nullable=False, server_default="1"),
        sa.Column("deleted_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("name", sa.String(200), nullable=False),
        sa.Column("default_unit", item_unit, nullable=False),
        sa.Column("category_id", sa.Integer(), sa.ForeignKey("categories.id"), nullable=True),
        sa.Column("preferred_store_id", sa.Integer(), sa.ForeignKey("stores.id"), nullable=True),
        sa.Column("notes", sa.Text(), nullable=True),
        sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
    )
    op.create_index("ix_products_sync_uuid", "products", ["sync_uuid"], unique=True)

    op.create_table(
        "store_alternatives",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("sync_uuid", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("version", sa.Integer(), nullable=False, server_default="1"),
        sa.Column("deleted_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("product_id", sa.Integer(), sa.ForeignKey("products.id"), nullable=True),
        sa.Column("item_name", sa.String(200), nullable=True),
        sa.Column("store_id", sa.Integer(), sa.ForeignKey("stores.id"), nullable=False),
        sa.Column("priority", sa.Integer(), nullable=False, server_default="10"),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
    )
    op.create_index("ix_store_alternatives_sync_uuid", "store_alternatives", ["sync_uuid"], unique=True)

    op.create_table(
        "shopping_sessions",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("profile_id", sa.Integer(), sa.ForeignKey("profiles.id"), nullable=False),
        sa.Column("store_id", sa.Integer(), sa.ForeignKey("stores.id"), nullable=False),
        sa.Column("started_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("last_seen_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("ended_at", sa.DateTime(timezone=True), nullable=True),
    )

    op.create_table(
        "audit_logs",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("actor_id", sa.Integer(), sa.ForeignKey("profiles.id"), nullable=True),
        sa.Column("action", sa.String(80), nullable=False),
        sa.Column("entity_type", sa.String(80), nullable=False),
        sa.Column("entity_id", sa.String(80), nullable=True),
        sa.Column("detail", sa.Text(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
    )

    op.add_column("shopping_items", sa.Column("category_id", sa.Integer(), sa.ForeignKey("categories.id"), nullable=True))
    op.add_column("shopping_items", sa.Column("product_id", sa.Integer(), sa.ForeignKey("products.id"), nullable=True))
    op.add_column("shopping_items", sa.Column("price", sa.Numeric(10, 2), nullable=True))
    op.add_column("shopping_items", sa.Column("not_found_at", sa.DateTime(timezone=True), nullable=True))
    op.add_column("shopping_items", sa.Column("purge_after", sa.DateTime(timezone=True), nullable=True))


def downgrade() -> None:
    op.drop_column("shopping_items", "purge_after")
    op.drop_column("shopping_items", "not_found_at")
    op.drop_column("shopping_items", "price")
    op.drop_column("shopping_items", "product_id")
    op.drop_column("shopping_items", "category_id")
    op.drop_table("audit_logs")
    op.drop_table("shopping_sessions")
    op.drop_table("store_alternatives")
    op.drop_table("products")
    op.drop_table("categories")
    op.drop_column("session_tokens", "admin_unlocked_until")
    op.drop_column("app_meta", "app_version")
    op.drop_column("app_meta", "guest_can_see_prices")
    op.drop_column("app_meta", "guest_can_shop")
    op.drop_column("app_meta", "guest_can_add")
    op.drop_column("app_meta", "trash_retention_days")
    op.drop_column("app_meta", "admin_pin_hash")
