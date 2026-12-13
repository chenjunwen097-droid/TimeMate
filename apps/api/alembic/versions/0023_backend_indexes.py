"""Backend indexes: messages/doll_miss composites (HNSW already in 0014).

Revision ID: 0023_backend_indexes
Revises: 0022_episode_one_active
Create Date: 2026-12-13
"""

from collections.abc import Sequence

from alembic import op

revision: str = "0023_backend_indexes"
down_revision: str | None = "0022_episode_one_active"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_index("ix_messages_couple_created_id", "messages", ["couple_id", "created_at", "id"])
    op.create_index(
        "ix_doll_miss_couple_sender_ack_created",
        "doll_miss_events",
        ["couple_id", "sender_user_id", "acknowledged_at", "created_at"],
    )
    op.create_index(
        "ix_doll_miss_sender_created",
        "doll_miss_events",
        ["sender_user_id", "created_at"],
    )
    bind = op.get_bind()
    if bind.dialect.name == "postgresql":
        op.execute(
            "CREATE INDEX IF NOT EXISTS ix_knowledge_cards_embedding_hnsw "
            "ON knowledge_cards USING hnsw (embedding vector_cosine_ops)"
        )


def downgrade() -> None:
    op.drop_index("ix_doll_miss_sender_created", table_name="doll_miss_events")
    op.drop_index("ix_doll_miss_couple_sender_ack_created", table_name="doll_miss_events")
    op.drop_index("ix_messages_couple_created_id", table_name="messages")
    # HNSW index belongs to 0014; do not drop it here.
