"""v1.0.0 public release version bump

Revision ID: 018_v1_public_release
Revises: 017_v75_exact_target_ui
Create Date: 2026-12-14

"""

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "018_v1_public_release"
down_revision: Union[str, None] = "017_v75_exact_target_ui"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.execute(sa.text("UPDATE app_meta SET app_version = '1.0.0' WHERE id IS NOT NULL"))


def downgrade() -> None:
    op.execute(sa.text("UPDATE app_meta SET app_version = '7.5.0' WHERE id IS NOT NULL"))
