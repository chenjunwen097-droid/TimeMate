"""Add avatar and optional gender profile fields.

Revision ID: 0011_profile_details
Revises: 0010_user_nickname
Create Date: 2026-11-16
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0011_profile_details"
down_revision: str | None = "0010_user_nickname"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column(
        "users",
        sa.Column(
            "avatar_key",
            sa.String(length=24),
            server_default="lavender",
            nullable=False,
        ),
    )
    op.add_column(
        "users",
        sa.Column("gender", sa.String(length=24), nullable=True),
    )


def downgrade() -> None:
    op.drop_column("users", "gender")
    op.drop_column("users", "avatar_key")
