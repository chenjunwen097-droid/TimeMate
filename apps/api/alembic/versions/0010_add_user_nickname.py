"""Add a required display nickname to users.

Revision ID: 0010_user_nickname
Revises: 0009_status_memory_removal
Create Date: 2026-11-16
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0010_user_nickname"
down_revision: str | None = "0009_status_memory_removal"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column("users", sa.Column("nickname", sa.String(length=20), nullable=True))
    op.execute(
        """
        UPDATE users
        SET nickname = LEFT(SPLIT_PART(email, '@', 1), 20)
        WHERE nickname IS NULL
        """
    )
    op.alter_column("users", "nickname", nullable=False)


def downgrade() -> None:
    op.drop_column("users", "nickname")
