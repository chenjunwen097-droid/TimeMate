"""add message interactions and shared memory state

Revision ID: 0012_message_interactions
Revises: 0011_profile_details
Create Date: 2026-11-17
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0012_message_interactions"
down_revision: str | None = "0011_profile_details"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column(
        "messages",
        sa.Column(
            "metadata_json",
            sa.Text(),
            nullable=False,
            server_default="{}",
        ),
    )
    op.add_column(
        "messages",
        sa.Column("reply_to_id", sa.String(length=36), nullable=True),
    )
    op.create_index("ix_messages_reply_to_id", "messages", ["reply_to_id"])
    op.create_foreign_key(
        "fk_messages_reply_to_id",
        "messages",
        "messages",
        ["reply_to_id"],
        ["id"],
        ondelete="SET NULL",
    )
    op.add_column(
        "messages",
        sa.Column("edited_at", sa.DateTime(timezone=True), nullable=True),
    )
    op.add_column(
        "messages",
        sa.Column("recalled_at", sa.DateTime(timezone=True), nullable=True),
    )
    op.add_column(
        "messages",
        sa.Column("favorite_at", sa.DateTime(timezone=True), nullable=True),
    )
    op.add_column(
        "messages",
        sa.Column("memory_removed_at", sa.DateTime(timezone=True), nullable=True),
    )
    op.add_column(
        "status_cards",
        sa.Column("favorite_at", sa.DateTime(timezone=True), nullable=True),
    )
    op.add_column(
        "status_cards",
        sa.Column("photo_object_key", sa.String(length=500), nullable=True),
    )
    op.create_table(
        "message_deletions",
        sa.Column("message_id", sa.String(length=36), nullable=False),
        sa.Column("user_id", sa.String(length=36), nullable=False),
        sa.Column(
            "deleted_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.func.now(),
        ),
        sa.ForeignKeyConstraint(["message_id"], ["messages.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("message_id", "user_id"),
    )


def downgrade() -> None:
    op.drop_table("message_deletions")
    op.drop_column("status_cards", "photo_object_key")
    op.drop_column("status_cards", "favorite_at")
    op.drop_column("messages", "memory_removed_at")
    op.drop_column("messages", "favorite_at")
    op.drop_column("messages", "recalled_at")
    op.drop_column("messages", "edited_at")
    op.drop_constraint("fk_messages_reply_to_id", "messages", type_="foreignkey")
    op.drop_index("ix_messages_reply_to_id", table_name="messages")
    op.drop_column("messages", "reply_to_id")
    op.drop_column("messages", "metadata_json")
