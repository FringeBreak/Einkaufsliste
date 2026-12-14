"""phase 5 push subscriptions and backup meta

Revision ID: 005_phase5
Revises: 004_phase4
Create Date: 2026-11-15

"""

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "005_phase5"
down_revision: Union[str, None] = "004_phase4"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column("app_meta", sa.Column("last_backup_at", sa.DateTime(timezone=True), nullable=True))
    op.add_column("app_meta", sa.Column("last_push_at", sa.DateTime(timezone=True), nullable=True))
    op.add_column(
        "app_meta",
        sa.Column("backup_retention_days", sa.Integer(), server_default="7", nullable=False),
    )

    op.create_table(
        "push_subscriptions",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("profile_id", sa.Integer(), sa.ForeignKey("profiles.id"), nullable=False),
        sa.Column("endpoint", sa.Text(), nullable=False),
        sa.Column("p256dh", sa.String(255), nullable=False),
        sa.Column("auth", sa.String(255), nullable=False),
        sa.Column("user_agent", sa.String(255), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("last_seen_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.UniqueConstraint("endpoint", name="uq_push_subscriptions_endpoint"),
    )
    op.create_index("ix_push_subscriptions_profile_id", "push_subscriptions", ["profile_id"])

    op.create_table(
        "notification_prefs",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("profile_id", sa.Integer(), sa.ForeignKey("profiles.id"), nullable=False),
        sa.Column("push_enabled", sa.Boolean(), server_default=sa.false(), nullable=False),
        sa.Column("notify_urgent", sa.Boolean(), server_default=sa.true(), nullable=False),
        sa.Column("notify_shopping_start", sa.Boolean(), server_default=sa.true(), nullable=False),
        sa.Column("notify_urgent_reminder", sa.Boolean(), server_default=sa.true(), nullable=False),
        sa.Column("quiet_start", sa.String(5), nullable=True),
        sa.Column("quiet_end", sa.String(5), nullable=True),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.UniqueConstraint("profile_id", name="uq_notification_prefs_profile"),
    )

    op.execute("UPDATE app_meta SET app_version = '5.0.0'")


def downgrade() -> None:
    op.drop_table("notification_prefs")
    op.drop_index("ix_push_subscriptions_profile_id", table_name="push_subscriptions")
    op.drop_table("push_subscriptions")
    op.drop_column("app_meta", "backup_retention_days")
    op.drop_column("app_meta", "last_push_at")
    op.drop_column("app_meta", "last_backup_at")
    op.execute("UPDATE app_meta SET app_version = '4.0.0'")
