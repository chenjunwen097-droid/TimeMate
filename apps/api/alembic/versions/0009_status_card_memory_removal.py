"""Track removed Status Card memory copies.

Revision ID: 0009_status_memory_removal
Revises: 0008_status_cards
Create Date: 2026-11-16
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0009_status_memory_removal"
down_revision: str | None = "0008_status_cards"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    columns = {column["name"] for column in sa.inspect(op.get_bind()).get_columns("status_cards")}
    if "memory_removed_at" not in columns:
        op.add_column(
            "status_cards",
            sa.Column("memory_removed_at", sa.DateTime(timezone=True), nullable=True),
        )


def downgrade() -> None:
    columns = {column["name"] for column in sa.inspect(op.get_bind()).get_columns("status_cards")}
    if "memory_removed_at" in columns:
        op.drop_column("status_cards", "memory_removed_at")
