"""v7 ux + mood themes version bump

Revision ID: 012_v7_ux_themes
Revises: 011_v65_scan_save_camera
Create Date: 2026-12-14

"""

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "012_v7_ux_themes"
down_revision: Union[str, None] = "011_v65_scan_save_camera"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.execute(sa.text("UPDATE app_meta SET app_version = '7.0.0' WHERE id IS NOT NULL"))


def downgrade() -> None:
    op.execute(sa.text("UPDATE app_meta SET app_version = '6.5.0' WHERE id IS NOT NULL"))
