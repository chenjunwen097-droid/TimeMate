"""Create user-private Private Vent sessions.

Revision ID: 0004_private_vent
Revises: 0003_messages
Create Date: 2026-11-15
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0004_private_vent"
down_revision: str | None = "0003_messages"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "private_vent_sessions",
        sa.Column("id", sa.String(length=36), nullable=False),
        sa.Column("user_id", sa.String(length=36), nullable=False),
        sa.Column("source_text", sa.Text(), nullable=False),
        sa.Column("surface_emotion", sa.Text(), nullable=False),
        sa.Column("triggering_event", sa.Text(), nullable=False),
        sa.Column("possible_need", sa.Text(), nullable=False),
        sa.Column("desired_response", sa.Text(), nullable=False),
        sa.Column("draft_emotion_only", sa.Text(), nullable=False),
        sa.Column("draft_need_minimal", sa.Text(), nullable=False),
        sa.Column("draft_original", sa.Text(), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("CURRENT_TIMESTAMP"),
            nullable=False,
        ),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        "ix_private_vent_sessions_user_id",
        "private_vent_sessions",
        ["user_id"],
    )
    op.create_index(
        "ix_private_vent_user_created_at",
        "private_vent_sessions",
        ["user_id", "created_at"],
    )
    op.create_index(
        "ix_private_vent_expires_at",
        "private_vent_sessions",
        ["expires_at"],
    )


def downgrade() -> None:
    op.drop_index("ix_private_vent_expires_at", table_name="private_vent_sessions")
    op.drop_index("ix_private_vent_user_created_at", table_name="private_vent_sessions")
    op.drop_index("ix_private_vent_sessions_user_id", table_name="private_vent_sessions")
    op.drop_table("private_vent_sessions")
