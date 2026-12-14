"""v6.1 feedback — version bump marker (schema already has theme/catalog fields)

Revision ID: 007_v61_feedback
Revises: 006_v2_ux_catalog
Create Date: 2026-11-15

"""

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "007_v61_feedback"
down_revision: Union[str, None] = "006_v2_ux_catalog"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    # No structural change; keep revision for orderly upgrades & seed version bump.
    op.execute(sa.text("UPDATE app_meta SET app_version = '6.1.0' WHERE id IS NOT NULL"))


def downgrade() -> None:
    op.execute(sa.text("UPDATE app_meta SET app_version = '6.0.0' WHERE id IS NOT NULL"))
