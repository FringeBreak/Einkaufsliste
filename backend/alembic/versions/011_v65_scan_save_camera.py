"""v6.5 scan save + camera restart version bump

Revision ID: 011_v65_scan_save_camera
Revises: 010_v64_phone_near_scan
Create Date: 2026-12-14

"""

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "011_v65_scan_save_camera"
down_revision: Union[str, None] = "010_v64_phone_near_scan"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.execute(sa.text("UPDATE app_meta SET app_version = '6.5.0' WHERE id IS NOT NULL"))


def downgrade() -> None:
    op.execute(sa.text("UPDATE app_meta SET app_version = '6.4.0' WHERE id IS NOT NULL"))
