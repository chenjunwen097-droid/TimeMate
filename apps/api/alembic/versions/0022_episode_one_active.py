"""One active assistant episode per user (partial unique index).

Revision ID: 0022_episode_one_active
Revises: 0021_doll_light_tables
Create Date: 2026-12-13
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0022_episode_one_active"
down_revision: str | None = "0021_doll_light_tables"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    bind = op.get_bind()
    # Archive duplicate active episodes, keeping the newest per user.
    rows = bind.execute(
        sa.text(
            "SELECT id, user_id FROM assistant_episodes WHERE status = 'active' "
            "ORDER BY user_id, created_at DESC, id DESC"
        )
    ).fetchall()
    seen: set[str] = set()
    for episode_id, user_id in rows:
        if user_id in seen:
            bind.execute(
                sa.text("UPDATE assistant_episodes SET status = 'archived' WHERE id = :id"),
                {"id": episode_id},
            )
        else:
            seen.add(user_id)
    op.create_index(
        "uq_assistant_episodes_one_active_per_user",
        "assistant_episodes",
        ["user_id"],
        unique=True,
        sqlite_where=sa.text("status = 'active'"),
        postgresql_where=sa.text("status = 'active'"),
    )


def downgrade() -> None:
    op.drop_index("uq_assistant_episodes_one_active_per_user", table_name="assistant_episodes")
