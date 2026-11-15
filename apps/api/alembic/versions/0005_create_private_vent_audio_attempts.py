"""Create private audio attempts and transcript fields.

Revision ID: 0005_private_vent_audio
Revises: 0004_private_vent
Create Date: 2026-11-15
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0005_private_vent_audio"
down_revision: str | None = "0004_private_vent"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column(
        "private_vent_sessions",
        sa.Column(
            "input_mode",
            sa.String(length=16),
            server_default=sa.text("'text'"),
            nullable=False,
        ),
    )
    op.add_column(
        "private_vent_sessions",
        sa.Column("transcript", sa.Text(), nullable=True),
    )
    op.create_table(
        "private_vent_audio_attempts",
        sa.Column("id", sa.String(length=36), nullable=False),
        sa.Column("user_id", sa.String(length=36), nullable=False),
        sa.Column("object_key", sa.String(length=512), nullable=False),
        sa.Column("content_type", sa.String(length=100), nullable=False),
        sa.Column("size_bytes", sa.Integer(), nullable=False),
        sa.Column(
            "state",
            sa.String(length=24),
            server_default=sa.text("'initiated'"),
            nullable=False,
        ),
        sa.Column("upload_expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("retry_expires_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("source_deleted_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("transcript", sa.Text(), nullable=True),
        sa.Column("reflection_id", sa.String(length=36), nullable=True),
        sa.Column(
            "attempt_count",
            sa.Integer(),
            server_default=sa.text("0"),
            nullable=False,
        ),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("CURRENT_TIMESTAMP"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(
            ["reflection_id"],
            ["private_vent_sessions.id"],
            ondelete="SET NULL",
        ),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("object_key"),
    )
    op.create_index(
        "ix_private_vent_audio_attempts_user_id",
        "private_vent_audio_attempts",
        ["user_id"],
    )
    op.create_index(
        "ix_private_vent_audio_user_created",
        "private_vent_audio_attempts",
        ["user_id", "created_at"],
    )
    op.create_index(
        "ix_private_vent_audio_upload_expires",
        "private_vent_audio_attempts",
        ["upload_expires_at"],
    )
    op.create_index(
        "ix_private_vent_audio_retry_expires",
        "private_vent_audio_attempts",
        ["retry_expires_at"],
    )


def downgrade() -> None:
    op.drop_index(
        "ix_private_vent_audio_retry_expires",
        table_name="private_vent_audio_attempts",
    )
    op.drop_index(
        "ix_private_vent_audio_upload_expires",
        table_name="private_vent_audio_attempts",
    )
    op.drop_index(
        "ix_private_vent_audio_user_created",
        table_name="private_vent_audio_attempts",
    )
    op.drop_index(
        "ix_private_vent_audio_attempts_user_id",
        table_name="private_vent_audio_attempts",
    )
    op.drop_table("private_vent_audio_attempts")
    op.drop_column("private_vent_sessions", "transcript")
    op.drop_column("private_vent_sessions", "input_mode")
