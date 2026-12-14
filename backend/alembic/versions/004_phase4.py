"""phase 4 product barcode for smart capture

Revision ID: 004_phase4
Revises: 003_phase3
Create Date: 2026-11-15

"""

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "004_phase4"
down_revision: Union[str, None] = "003_phase3"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column("products", sa.Column("barcode", sa.String(64), nullable=True))
    op.create_index("ix_products_barcode", "products", ["barcode"], unique=True)
    op.execute("UPDATE app_meta SET app_version = '4.0.0'")


def downgrade() -> None:
    op.drop_index("ix_products_barcode", table_name="products")
    op.drop_column("products", "barcode")
    op.execute("UPDATE app_meta SET app_version = '3.0.0'")
