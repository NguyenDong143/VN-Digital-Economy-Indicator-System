"""Increase dti_beta_params and ict_spending_params precision to Numeric(28, 16)

Revision ID: 0004_increase_param_precision
Revises: 0003_increase_macro_precision
Create Date: 2026-12-21 11:35:00
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "0004_increase_param_precision"
down_revision: Union[str, None] = "0003_increase_macro_precision"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    with op.batch_alter_table("dti_beta_params") as batch_op:
        for col in ("dti_value", "beta_vn_input", "beta_calculated"):
            batch_op.alter_column(
                col,
                existing_type=sa.Numeric(precision=16, scale=10),
                type_=sa.Numeric(precision=28, scale=16),
                existing_nullable=True,
            )

    with op.batch_alter_table("ict_spending_params") as batch_op:
        for col in ("ict_national_rate", "conversion_factor", "ict_province_rate"):
            batch_op.alter_column(
                col,
                existing_type=sa.Numeric(precision=16, scale=10),
                type_=sa.Numeric(precision=28, scale=16),
                existing_nullable=True,
            )


def downgrade() -> None:
    with op.batch_alter_table("ict_spending_params") as batch_op:
        for col in ("ict_province_rate", "conversion_factor", "ict_national_rate"):
            batch_op.alter_column(
                col,
                existing_type=sa.Numeric(precision=28, scale=16),
                type_=sa.Numeric(precision=16, scale=10),
                existing_nullable=True,
            )

    with op.batch_alter_table("dti_beta_params") as batch_op:
        for col in ("beta_calculated", "beta_vn_input", "dti_value"):
            batch_op.alter_column(
                col,
                existing_type=sa.Numeric(precision=28, scale=16),
                type_=sa.Numeric(precision=16, scale=10),
                existing_nullable=True,
            )
