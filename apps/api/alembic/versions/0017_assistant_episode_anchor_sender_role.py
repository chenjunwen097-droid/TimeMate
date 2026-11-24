"""add anchor_sender_role to assistant_episodes

Revision ID: 0017_episode_anchor_sender_role
Revises: 0016_diaries_and_avatar
Create Date: 2026-11-24
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0017_episode_anchor_sender_role"
down_revision: str | None = "0016_diaries_and_avatar"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column(
        "assistant_episodes",
        sa.Column("anchor_sender_role", sa.String(length=16), nullable=True),
    )


def downgrade() -> None:
    op.drop_column("assistant_episodes", "anchor_sender_role")
