"""v6.2 store uploaded logos + version bump

Revision ID: 008_v62_store_logos
Revises: 007_v61_feedback
Create Date: 2026-11-15

"""

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "008_v62_store_logos"
down_revision: Union[str, None] = "007_v61_feedback"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column("stores", sa.Column("logo_path", sa.String(512), nullable=True))
    op.execute(sa.text("UPDATE app_meta SET app_version = '6.2.0' WHERE id IS NOT NULL"))


def downgrade() -> None:
    op.drop_column("stores", "logo_path")
    op.execute(sa.text("UPDATE app_meta SET app_version = '6.1.0' WHERE id IS NOT NULL"))
