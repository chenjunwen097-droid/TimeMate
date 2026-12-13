"""Add client_request_id idempotency key to assistant_messages.

Revision ID: 0023_mamai_client_request
Revises: 0022_capsule_state
Create Date: 2026-12-13
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0023_mamai_client_request"
down_revision: str | None = "0022_capsule_state"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    with op.batch_alter_table("assistant_messages") as batch_op:
        batch_op.add_column(
            sa.Column("client_request_id", sa.String(length=128), nullable=True)
        )
        batch_op.create_unique_constraint(
            "uq_assistant_messages_user_client_request",
            ["user_id", "client_request_id"],
        )


def downgrade() -> None:
    with op.batch_alter_table("assistant_messages") as batch_op:
        batch_op.drop_constraint(
            "uq_assistant_messages_user_client_request", type_="unique"
        )
        batch_op.drop_column("client_request_id")
