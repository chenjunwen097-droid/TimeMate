"""Create latest-state Understanding Feedback records.

Revision ID: 0007_understanding_feedback
Revises: 0006_partner_status
Create Date: 2026-11-15
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0007_understanding_feedback"
down_revision: str | None = "0006_partner_status"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "understanding_feedback",
        sa.Column("message_id", sa.String(length=36), nullable=False),
        sa.Column("receiver_id", sa.String(length=36), nullable=False),
        sa.Column("state", sa.String(length=24), nullable=False),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("CURRENT_TIMESTAMP"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(["message_id"], ["messages.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["receiver_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("message_id", "receiver_id"),
    )
    op.create_index(
        "ix_understanding_feedback_receiver_id",
        "understanding_feedback",
        ["receiver_id"],
    )


def downgrade() -> None:
    op.drop_index(
        "ix_understanding_feedback_receiver_id",
        table_name="understanding_feedback",
    )
    op.drop_table("understanding_feedback")
