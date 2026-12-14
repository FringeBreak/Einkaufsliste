"""v6.4 phone near scan (no digital zoom) version bump

Revision ID: 010_v64_phone_near_scan
Revises: 009_v63_scan_import
Create Date: 2026-11-15

"""

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "010_v64_phone_near_scan"
down_revision: Union[str, None] = "009_v63_scan_import"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.execute(sa.text("UPDATE app_meta SET app_version = '6.4.0' WHERE id IS NOT NULL"))


def downgrade() -> None:
    op.execute(sa.text("UPDATE app_meta SET app_version = '6.3.0' WHERE id IS NOT NULL"))
