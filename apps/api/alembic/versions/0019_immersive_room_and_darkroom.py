"""create immersive room state, darkroom prints, and user copresence preference

Revision ID: 0019_immersive_room_darkroom
Revises: 0018_user_vocal_emotion_pref
Create Date: 2026-11-26
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0019_immersive_room_darkroom"
down_revision: str | None = "0018_user_vocal_emotion_pref"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column(
        "users",
        sa.Column(
            "room_copresence_enabled",
            sa.Boolean(),
            nullable=False,
            server_default=sa.true(),
        ),
    )
    op.create_table(
        "couple_room_states",
        sa.Column(
            "couple_id",
            sa.String(length=36),
            sa.ForeignKey("couples.id", ondelete="CASCADE"),
            primary_key=True,
        ),
        sa.Column(
            "atmosphere",
            sa.String(length=24),
            nullable=False,
            server_default="auto",
        ),
        sa.Column(
            "lamp_lit_by_user_id",
            sa.String(length=36),
            sa.ForeignKey("users.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column("lamp_lit_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.func.now(),
        ),
    )
    op.create_table(
        "room_darkroom_prints",
        sa.Column("id", sa.String(length=36), primary_key=True),
        sa.Column(
            "couple_id",
            sa.String(length=36),
            sa.ForeignKey("couples.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "created_by_user_id",
            sa.String(length=36),
            sa.ForeignKey("users.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("source_type", sa.String(length=24), nullable=False),
        sa.Column("source_id", sa.String(length=64), nullable=True),
        sa.Column("photo_object_key", sa.String(length=500), nullable=False),
        sa.Column("negative_object_key", sa.String(length=500), nullable=True),
        sa.Column("caption", sa.String(length=200), nullable=False, server_default=""),
        sa.Column("mood_key", sa.String(length=24), nullable=True),
        sa.Column("captured_date", sa.String(length=16), nullable=False),
        sa.Column("wall_slot_index", sa.Integer(), nullable=False, server_default="0"),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.func.now(),
        ),
    )
    op.create_index(
        "ix_room_darkroom_prints_couple_created",
        "room_darkroom_prints",
        ["couple_id", "created_at"],
    )


def downgrade() -> None:
    op.drop_index("ix_room_darkroom_prints_couple_created", table_name="room_darkroom_prints")
    op.drop_table("room_darkroom_prints")
    op.drop_table("couple_room_states")
    op.drop_column("users", "room_copresence_enabled")
