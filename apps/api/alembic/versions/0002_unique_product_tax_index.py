"""Add partial unique index for PRODUCT_TAX macro inputs

Revision ID: 0002_unique_product_tax_index
Revises: 0001_initial_schema
Create Date: 2026-12-09 11:30:00
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "0002_unique_product_tax_index"
down_revision: Union[str, None] = "0001_initial_schema"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    # Remove any duplicate PRODUCT_TAX rows (keeping the latest id per province/period)
    op.execute(
        sa.text(
            """
            DELETE FROM macro_inputs
            WHERE entry_type = 'PRODUCT_TAX'
              AND sector_id IS NULL
              AND id NOT IN (
                  SELECT MAX(id)
                  FROM macro_inputs
                  WHERE entry_type = 'PRODUCT_TAX' AND sector_id IS NULL
                  GROUP BY province_id, period_type, year, quarter
              )
            """
        )
    )
    op.create_index(
        "uq_macro_input_product_tax",
        "macro_inputs",
        ["province_id", "period_type", "year", "quarter"],
        unique=True,
        sqlite_where=sa.text("entry_type = 'PRODUCT_TAX' AND sector_id IS NULL"),
        postgresql_where=sa.text("entry_type = 'PRODUCT_TAX' AND sector_id IS NULL"),
    )


def downgrade() -> None:
    op.drop_index("uq_macro_input_product_tax", table_name="macro_inputs")
