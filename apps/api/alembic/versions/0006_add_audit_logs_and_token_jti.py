"""Add security_audit_logs table, users.refresh_jti, and updated_by/updated_at tracking

Revision ID: 0006_add_audit_logs_and_token_jti
Revises: 0005_add_user_token_version
Create Date: 2027-01-01 04:20:00
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "0006_add_audit_logs_and_token_jti"
down_revision: Union[str, None] = "0005_add_user_token_version"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "security_audit_logs",
        sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("request_id", sa.String(length=64), nullable=True),
        sa.Column("event_type", sa.String(length=64), nullable=False),
        sa.Column("status", sa.String(length=16), nullable=False),
        sa.Column("actor_user_id", sa.Integer(), nullable=True),
        sa.Column("actor_email", sa.String(length=255), nullable=True),
        sa.Column("target_type", sa.String(length=64), nullable=True),
        sa.Column("target_id", sa.String(length=128), nullable=True),
        sa.Column("ip_address", sa.String(length=64), nullable=True),
        sa.Column("user_agent", sa.String(length=255), nullable=True),
        sa.Column("details_json", sa.Text(), nullable=True),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_security_audit_logs_created_at", "security_audit_logs", ["created_at"], unique=False)
    op.create_index("ix_security_audit_logs_request_id", "security_audit_logs", ["request_id"], unique=False)
    op.create_index("ix_security_audit_logs_event_type", "security_audit_logs", ["event_type"], unique=False)
    op.create_index("ix_security_audit_logs_status", "security_audit_logs", ["status"], unique=False)
    op.create_index("ix_security_audit_logs_actor_user_id", "security_audit_logs", ["actor_user_id"], unique=False)
    op.create_index("ix_security_audit_logs_actor_email", "security_audit_logs", ["actor_email"], unique=False)

    op.add_column("users", sa.Column("refresh_jti", sa.String(length=64), nullable=True))
    op.add_column("users", sa.Column("updated_by", sa.Integer(), nullable=True))
    op.add_column("users", sa.Column("updated_at", sa.DateTime(timezone=True), nullable=True))

    op.add_column("dti_beta_params", sa.Column("updated_by", sa.Integer(), nullable=True))
    op.add_column("dti_beta_params", sa.Column("updated_at", sa.DateTime(timezone=True), nullable=True))

    op.add_column("ict_spending_params", sa.Column("updated_by", sa.Integer(), nullable=True))
    op.add_column("ict_spending_params", sa.Column("updated_at", sa.DateTime(timezone=True), nullable=True))

    op.add_column("sectors", sa.Column("updated_by", sa.Integer(), nullable=True))
    op.add_column("sectors", sa.Column("updated_at", sa.DateTime(timezone=True), nullable=True))


def downgrade() -> None:
    with op.batch_alter_table("sectors") as batch_op:
        batch_op.drop_column("updated_at")
        batch_op.drop_column("updated_by")

    with op.batch_alter_table("ict_spending_params") as batch_op:
        batch_op.drop_column("updated_at")
        batch_op.drop_column("updated_by")

    with op.batch_alter_table("dti_beta_params") as batch_op:
        batch_op.drop_column("updated_at")
        batch_op.drop_column("updated_by")

    with op.batch_alter_table("users") as batch_op:
        batch_op.drop_column("updated_at")
        batch_op.drop_column("updated_by")
        batch_op.drop_column("refresh_jti")

    op.drop_index("ix_security_audit_logs_actor_email", table_name="security_audit_logs")
    op.drop_index("ix_security_audit_logs_actor_user_id", table_name="security_audit_logs")
    op.drop_index("ix_security_audit_logs_status", table_name="security_audit_logs")
    op.drop_index("ix_security_audit_logs_event_type", table_name="security_audit_logs")
    op.drop_index("ix_security_audit_logs_request_id", table_name="security_audit_logs")
    op.drop_index("ix_security_audit_logs_created_at", table_name="security_audit_logs")
    op.drop_table("security_audit_logs")
