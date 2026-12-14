"""v7.4 high UX — demand-only home version bump

Revision ID: 016_v74_high_ux
Revises: 015_v73_usability
Create Date: 2026-12-14

"""

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "016_v74_high_ux"
down_revision: Union[str, None] = "015_v73_usability"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.execute(sa.text("UPDATE app_meta SET app_version = '7.4.0' WHERE id IS NOT NULL"))


def downgrade() -> None:
    op.execute(sa.text("UPDATE app_meta SET app_version = '7.3.0' WHERE id IS NOT NULL"))
