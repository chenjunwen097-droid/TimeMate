"""create knowledge cards table with pgvector

Revision ID: 0014_knowledge_cards_pgvector
Revises: 0013_assistant_conversation
Create Date: 2026-11-22
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from app.models.knowledge_card import _PostgresVector
from sqlalchemy.dialects import postgresql

revision: str = "0014_knowledge_cards_pgvector"
down_revision: str | None = "0013_assistant_conversation"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    bind = op.get_bind()
    is_pg = bind.dialect.name == "postgresql"
    if is_pg:
        op.execute("CREATE EXTENSION IF NOT EXISTS vector")

    json_type = postgresql.JSONB() if is_pg else sa.JSON()
    vector_type = _PostgresVector(1024) if is_pg else sa.Text()

    op.create_table(
        "knowledge_cards",
        sa.Column("id", sa.String(length=120), nullable=False),
        sa.Column("category", sa.String(length=24), nullable=False),
        sa.Column("title", sa.String(length=200), nullable=False),
        sa.Column("source_work", sa.String(length=200), nullable=False),
        sa.Column("region", sa.String(length=32), nullable=False),
        sa.Column("work_type", sa.String(length=32), nullable=False),
        sa.Column("conflict_tags", json_type, nullable=False),
        sa.Column("applicable_skills", json_type, nullable=False),
        sa.Column("reusability_score", sa.SmallInteger(), nullable=False),
        sa.Column("card_payload", json_type, nullable=False),
        sa.Column("search_text", sa.Text(), nullable=False),
        sa.Column("content_hash", sa.String(length=64), nullable=False, server_default=""),
        sa.Column("embedding", vector_type, nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.func.now(),
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.func.now(),
        ),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_knowledge_cards_category", "knowledge_cards", ["category"])
    op.create_index(
        "ix_knowledge_cards_reusability_score",
        "knowledge_cards",
        ["reusability_score"],
    )
    if is_pg:
        op.execute(
            "CREATE INDEX IF NOT EXISTS ix_knowledge_cards_embedding_hnsw "
            "ON knowledge_cards USING hnsw (embedding vector_cosine_ops)"
        )


def downgrade() -> None:
    bind = op.get_bind()
    if bind.dialect.name == "postgresql":
        op.execute("DROP INDEX IF EXISTS ix_knowledge_cards_embedding_hnsw")
    op.drop_index("ix_knowledge_cards_reusability_score", table_name="knowledge_cards")
    op.drop_index("ix_knowledge_cards_category", table_name="knowledge_cards")
    op.drop_table("knowledge_cards")
