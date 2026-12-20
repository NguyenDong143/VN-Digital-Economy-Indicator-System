"""Increase macro_inputs numeric precision to Numeric(28, 10)

Revision ID: 0003_increase_macro_precision
Revises: 0002_unique_product_tax_index
Create Date: 2026-12-21 00:30:00
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "0003_increase_macro_precision"
down_revision: Union[str, None] = "0002_unique_product_tax_index"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    with op.batch_alter_table("macro_inputs") as batch_op:
        batch_op.alter_column(
            "go_value",
            existing_type=sa.Numeric(precision=22, scale=4),
            type_=sa.Numeric(precision=28, scale=10),
            existing_nullable=True,
        )
        batch_op.alter_column(
            "va_value",
            existing_type=sa.Numeric(precision=22, scale=4),
            type_=sa.Numeric(precision=28, scale=10),
            existing_nullable=True,
        )


def downgrade() -> None:
    with op.batch_alter_table("macro_inputs") as batch_op:
        batch_op.alter_column(
            "va_value",
            existing_type=sa.Numeric(precision=28, scale=10),
            type_=sa.Numeric(precision=22, scale=4),
            existing_nullable=True,
        )
        batch_op.alter_column(
            "go_value",
            existing_type=sa.Numeric(precision=28, scale=10),
            type_=sa.Numeric(precision=22, scale=4),
            existing_nullable=True,
        )
