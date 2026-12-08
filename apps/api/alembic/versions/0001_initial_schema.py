"""Initial database schema

Revision ID: 0001_initial_schema
Revises:
Create Date: 2026-12-04 22:30:00
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "0001_initial_schema"
down_revision: Union[str, None] = None
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "provinces",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("code", sa.String(length=16), nullable=False),
        sa.Column("name", sa.String(length=120), nullable=False),
        sa.Column("is_national", sa.Boolean(), nullable=False),
        sa.Column("is_active", sa.Boolean(), nullable=False),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("name"),
    )
    op.create_index(op.f("ix_provinces_code"), "provinces", ["code"], unique=True)

    op.create_table(
        "sectors",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("code", sa.String(length=16), nullable=False),
        sa.Column("name", sa.String(length=255), nullable=False),
        sa.Column("is_core_ict", sa.Boolean(), nullable=False),
        sa.Column("display_order", sa.Integer(), nullable=False),
        sa.Column("is_active", sa.Boolean(), nullable=False),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(op.f("ix_sectors_code"), "sectors", ["code"], unique=True)

    op.create_table(
        "users",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("email", sa.String(length=150), nullable=False),
        sa.Column("hashed_password", sa.String(length=255), nullable=False),
        sa.Column("full_name", sa.String(length=120), nullable=False),
        sa.Column("role", sa.Enum("LAB_ADMIN", "PROVINCE_USER", name="userrole"), nullable=False),
        sa.Column("province_id", sa.Integer(), nullable=True),
        sa.Column("is_active", sa.Boolean(), nullable=False),
        sa.ForeignKeyConstraint(["province_id"], ["provinces.id"]),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(op.f("ix_users_email"), "users", ["email"], unique=True)

    op.create_table(
        "dti_beta_params",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("province_id", sa.Integer(), nullable=False),
        sa.Column("year", sa.Integer(), nullable=False),
        sa.Column("dti_value", sa.Numeric(precision=16, scale=10), nullable=True),
        sa.Column("beta_vn_input", sa.Numeric(precision=16, scale=10), nullable=True),
        sa.Column("beta_calculated", sa.Numeric(precision=16, scale=10), nullable=True),
        sa.ForeignKeyConstraint(["province_id"], ["provinces.id"]),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("province_id", "year", name="uq_dti_beta_year"),
    )
    op.create_index(op.f("ix_dti_beta_params_province_id"), "dti_beta_params", ["province_id"], unique=False)
    op.create_index(op.f("ix_dti_beta_params_year"), "dti_beta_params", ["year"], unique=False)

    op.create_table(
        "ict_spending_params",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("province_id", sa.Integer(), nullable=False),
        sa.Column("sector_id", sa.Integer(), nullable=False),
        sa.Column("year", sa.Integer(), nullable=False),
        sa.Column("ict_national_rate", sa.Numeric(precision=16, scale=10), nullable=True),
        sa.Column("conversion_factor", sa.Numeric(precision=16, scale=10), nullable=True),
        sa.Column("ict_province_rate", sa.Numeric(precision=16, scale=10), nullable=True),
        sa.ForeignKeyConstraint(["province_id"], ["provinces.id"]),
        sa.ForeignKeyConstraint(["sector_id"], ["sectors.id"]),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("province_id", "sector_id", "year", name="uq_ict_param"),
    )
    op.create_index(op.f("ix_ict_spending_params_province_id"), "ict_spending_params", ["province_id"], unique=False)
    op.create_index(op.f("ix_ict_spending_params_sector_id"), "ict_spending_params", ["sector_id"], unique=False)
    op.create_index(op.f("ix_ict_spending_params_year"), "ict_spending_params", ["year"], unique=False)

    op.create_table(
        "macro_inputs",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("province_id", sa.Integer(), nullable=False),
        sa.Column("sector_id", sa.Integer(), nullable=True),
        sa.Column("entry_type", sa.Enum("SECTOR", "PRODUCT_TAX", name="entrytype"), nullable=False),
        sa.Column("period_type", sa.Enum("YEAR", "QUARTER", name="periodtype"), nullable=False),
        sa.Column("year", sa.Integer(), nullable=False),
        sa.Column("quarter", sa.Integer(), nullable=False),
        sa.Column("go_value", sa.Numeric(precision=22, scale=4), nullable=True),
        sa.Column("va_value", sa.Numeric(precision=22, scale=4), nullable=True),
        sa.Column("updated_by", sa.Integer(), nullable=True),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["province_id"], ["provinces.id"]),
        sa.ForeignKeyConstraint(["sector_id"], ["sectors.id"]),
        sa.ForeignKeyConstraint(["updated_by"], ["users.id"]),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint(
            "province_id",
            "sector_id",
            "entry_type",
            "period_type",
            "year",
            "quarter",
            name="uq_macro_input",
        ),
    )
    op.create_index(op.f("ix_macro_inputs_province_id"), "macro_inputs", ["province_id"], unique=False)
    op.create_index(op.f("ix_macro_inputs_year"), "macro_inputs", ["year"], unique=False)


def downgrade() -> None:
    op.drop_index(op.f("ix_macro_inputs_year"), table_name="macro_inputs")
    op.drop_index(op.f("ix_macro_inputs_province_id"), table_name="macro_inputs")
    op.drop_table("macro_inputs")
    op.drop_index(op.f("ix_ict_spending_params_year"), table_name="ict_spending_params")
    op.drop_index(op.f("ix_ict_spending_params_sector_id"), table_name="ict_spending_params")
    op.drop_index(op.f("ix_ict_spending_params_province_id"), table_name="ict_spending_params")
    op.drop_table("ict_spending_params")
    op.drop_index(op.f("ix_dti_beta_params_year"), table_name="dti_beta_params")
    op.drop_index(op.f("ix_dti_beta_params_province_id"), table_name="dti_beta_params")
    op.drop_table("dti_beta_params")
    op.drop_index(op.f("ix_users_email"), table_name="users")
    op.drop_table("users")
    op.drop_index(op.f("ix_sectors_code"), table_name="sectors")
    op.drop_table("sectors")
    op.drop_index(op.f("ix_provinces_code"), table_name="provinces")
    op.drop_table("provinces")
