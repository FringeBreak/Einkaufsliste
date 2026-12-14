"""v7.5 exact target UI version bump

Revision ID: 017_v75_exact_target_ui
Revises: 016_v74_high_ux
Create Date: 2026-12-14

"""

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "017_v75_exact_target_ui"
down_revision: Union[str, None] = "016_v74_high_ux"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.execute(sa.text("UPDATE app_meta SET app_version = '7.5.0' WHERE id IS NOT NULL"))


def downgrade() -> None:
    op.execute(sa.text("UPDATE app_meta SET app_version = '7.4.0' WHERE id IS NOT NULL"))
