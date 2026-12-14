"""v6.3 near scan (no zoom) + per-store import version bump

Revision ID: 009_v63_scan_import
Revises: 008_v62_store_logos
Create Date: 2026-11-15

"""

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "009_v63_scan_import"
down_revision: Union[str, None] = "008_v62_store_logos"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.execute(sa.text("UPDATE app_meta SET app_version = '6.3.0' WHERE id IS NOT NULL"))


def downgrade() -> None:
    op.execute(sa.text("UPDATE app_meta SET app_version = '6.2.0' WHERE id IS NOT NULL"))
