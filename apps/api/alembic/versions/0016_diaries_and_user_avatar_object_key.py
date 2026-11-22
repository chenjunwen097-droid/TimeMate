"""add diaries table and user avatar_object_key

Revision ID: 0016_diaries_and_avatar
Revises: 0015_monitoring_and_memories
Create Date: 2026-11-22
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0016_diaries_and_avatar"
down_revision: str | None = "0015_monitoring_and_memories"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column(
        "users",
        sa.Column("avatar_object_key", sa.String(length=255), nullable=True),
    )
    op.create_table(
        "diaries",
        sa.Column("id", sa.String(length=36), nullable=False),
        sa.Column("user_id", sa.String(length=36), nullable=False),
        sa.Column("entry_date", sa.String(length=10), nullable=False),
        sa.Column("title", sa.String(length=120), nullable=True),
        sa.Column("mood", sa.String(length=32), nullable=True),
        sa.Column("content", sa.Text(), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_diaries_user_id", "diaries", ["user_id"])
    op.create_index("ix_diaries_entry_date", "diaries", ["entry_date"])
    op.create_index(
        "ix_diaries_user_date_created",
        "diaries",
        ["user_id", "entry_date", "created_at"],
    )


def downgrade() -> None:
    op.drop_index("ix_diaries_user_date_created", table_name="diaries")
    op.drop_index("ix_diaries_entry_date", table_name="diaries")
    op.drop_index("ix_diaries_user_id", table_name="diaries")
    op.drop_table("diaries")
    op.drop_column("users", "avatar_object_key")
