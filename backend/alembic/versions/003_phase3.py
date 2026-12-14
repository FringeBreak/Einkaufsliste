"""phase 3 offline sync mutation log

Revision ID: 003_phase3
Revises: 002_phase2
Create Date: 2026-11-15

"""

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "003_phase3"
down_revision: Union[str, None] = "002_phase2"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "sync_mutation_logs",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("client_mutation_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("entity_type", sa.String(40), nullable=False),
        sa.Column("sync_uuid", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("op", sa.String(40), nullable=False),
        sa.Column("result_json", sa.Text(), nullable=True),
        sa.Column(
            "applied_at",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
        sa.UniqueConstraint("client_mutation_id", name="uq_sync_mutation_client_id"),
    )
    op.create_index("ix_sync_mutation_logs_client_mutation_id", "sync_mutation_logs", ["client_mutation_id"])
    op.create_index("ix_sync_mutation_logs_sync_uuid", "sync_mutation_logs", ["sync_uuid"])

    op.execute("UPDATE app_meta SET app_version = '3.0.0'")


def downgrade() -> None:
    op.drop_index("ix_sync_mutation_logs_sync_uuid", table_name="sync_mutation_logs")
    op.drop_index("ix_sync_mutation_logs_client_mutation_id", table_name="sync_mutation_logs")
    op.drop_table("sync_mutation_logs")
    op.execute("UPDATE app_meta SET app_version = '2.0.1'")
