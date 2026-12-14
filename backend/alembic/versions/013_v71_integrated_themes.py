"""v7.1 integrated themes version bump

Revision ID: 013_v71_integrated_themes
Revises: 012_v7_ux_themes
Create Date: 2026-12-14

"""

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "013_v71_integrated_themes"
down_revision: Union[str, None] = "012_v7_ux_themes"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.execute(sa.text("UPDATE app_meta SET app_version = '7.1.0' WHERE id IS NOT NULL"))


def downgrade() -> None:
    op.execute(sa.text("UPDATE app_meta SET app_version = '7.0.0' WHERE id IS NOT NULL"))
