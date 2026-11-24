"""add vocal_emotion_enabled to users

Revision ID: 0018_user_vocal_emotion_pref
Revises: 0017_episode_anchor_sender_role
Create Date: 2026-11-24
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0018_user_vocal_emotion_pref"
down_revision: str | None = "0017_episode_anchor_sender_role"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column(
        "users",
        sa.Column(
            "vocal_emotion_enabled",
            sa.Boolean(),
            nullable=False,
            server_default=sa.true(),
        ),
    )


def downgrade() -> None:
    op.drop_column("users", "vocal_emotion_enabled")
