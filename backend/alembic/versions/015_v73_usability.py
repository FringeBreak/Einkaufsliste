"""v7.3 usability polish version bump

Revision ID: 015_v73_usability
Revises: 014_v72_theme_graphics
Create Date: 2026-12-14

"""

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "015_v73_usability"
down_revision: Union[str, None] = "014_v72_theme_graphics"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.execute(sa.text("UPDATE app_meta SET app_version = '7.3.0' WHERE id IS NOT NULL"))


def downgrade() -> None:
    op.execute(sa.text("UPDATE app_meta SET app_version = '7.2.0' WHERE id IS NOT NULL"))
