"""Add token_version column to users for instant JWT revocation

Revision ID: 0005_add_user_token_version
Revises: 0004_increase_param_precision
Create Date: 2026-12-31 10:40:00
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "0005_add_user_token_version"
down_revision: Union[str, None] = "0004_increase_param_precision"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column(
        "users",
        sa.Column("token_version", sa.Integer(), nullable=False, server_default="1"),
    )


def downgrade() -> None:
    with op.batch_alter_table("users") as batch_op:
        batch_op.drop_column("token_version")
