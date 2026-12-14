"""v2 themes, store logos, product images, catalog cache

Revision ID: 006_v2_ux_catalog
Revises: 005_phase5
Create Date: 2026-11-15

"""

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "006_v2_ux_catalog"
down_revision: Union[str, None] = "005_phase5"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

STORE_LOGOS = {
    "Aldi Süd": "aldi-sued",
    "Edeka": "edeka",
    "Rossmann": "rossmann",
    "dm": "dm",
    "Toom": "toom",
    "Apotheke": "apotheke",
    "Getränkemarkt": "getraenkemarkt",
    "Penny": "penny",
    "Bäcker": "baecker",
}


def upgrade() -> None:
    op.add_column(
        "profiles",
        sa.Column("theme_pack", sa.String(40), server_default="frischmarkt", nullable=False),
    )
    op.add_column("stores", sa.Column("logo_key", sa.String(64), nullable=True))
    op.add_column("products", sa.Column("image_url", sa.Text(), nullable=True))
    op.add_column("products", sa.Column("image_path", sa.String(512), nullable=True))
    op.add_column("products", sa.Column("source", sa.String(40), nullable=True))
    op.add_column("products", sa.Column("source_ref", sa.String(255), nullable=True))

    op.create_table(
        "catalog_cache",
        sa.Column("barcode", sa.String(64), primary_key=True),
        sa.Column("name", sa.String(200), nullable=False),
        sa.Column("brand", sa.String(120), nullable=True),
        sa.Column("image_url", sa.Text(), nullable=True),
        sa.Column("source", sa.String(40), nullable=False),
        sa.Column("source_ref", sa.String(255), nullable=True),
        sa.Column("default_unit", sa.String(40), server_default="stueck", nullable=False),
        sa.Column("raw_json", sa.Text(), nullable=True),
        sa.Column("fetched_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
    )

    conn = op.get_bind()
    for name, key in STORE_LOGOS.items():
        conn.execute(
            sa.text("UPDATE stores SET logo_key = :key WHERE name = :name AND logo_key IS NULL"),
            {"key": key, "name": name},
        )


def downgrade() -> None:
    op.drop_table("catalog_cache")
    op.drop_column("products", "source_ref")
    op.drop_column("products", "source")
    op.drop_column("products", "image_path")
    op.drop_column("products", "image_url")
    op.drop_column("stores", "logo_key")
    op.drop_column("profiles", "theme_pack")
