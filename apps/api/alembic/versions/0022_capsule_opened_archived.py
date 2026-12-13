"""Add capsule opened/archived timestamps to messages.

Revision ID: 0022_capsule_state
Revises: 0021_doll_light_tables
Create Date: 2026-12-13
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0022_capsule_state"
down_revision: str | None = "0021_doll_light_tables"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column(
        "messages",
        sa.Column("capsule_opened_at", sa.DateTime(timezone=True), nullable=True),
    )
    op.add_column(
        "messages",
        sa.Column("capsule_archived_at", sa.DateTime(timezone=True), nullable=True),
    )


def downgrade() -> None:
    op.drop_column("messages", "capsule_archived_at")
    op.drop_column("messages", "capsule_opened_at")
