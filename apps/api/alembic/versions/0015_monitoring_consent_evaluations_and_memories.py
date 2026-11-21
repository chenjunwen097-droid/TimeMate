"""add monitoring consent, evaluations, conflict analyses, and private memories

Revision ID: 0015_monitoring_and_memories
Revises: 0014_knowledge_cards_pgvector
Create Date: 2026-11-22
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0015_monitoring_and_memories"
down_revision: str | None = "0014_knowledge_cards_pgvector"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    bind = op.get_bind()
    json_type = postgresql.JSONB() if bind.dialect.name == "postgresql" else sa.JSON()

    op.add_column(
        "couples",
        sa.Column("unlinked_at", sa.DateTime(timezone=True), nullable=True),
    )
    op.add_column(
        "couples",
        sa.Column("retention_expires_at", sa.DateTime(timezone=True), nullable=True),
    )
    op.add_column(
        "couple_members",
        sa.Column("monitoring_consent_at", sa.DateTime(timezone=True), nullable=True),
    )

    op.create_table(
        "relationship_evaluations",
        sa.Column("id", sa.String(length=36), nullable=False),
        sa.Column("couple_id", sa.String(length=36), nullable=False),
        sa.Column("state", sa.String(length=24), nullable=False),
        sa.Column("confidence", sa.Float(), nullable=False),
        sa.Column("signals", json_type, nullable=False),
        sa.Column("rolling_summary", sa.Text(), nullable=False),
        sa.Column(
            "should_notify",
            sa.Boolean(),
            nullable=False,
            server_default=sa.false(),
        ),
        sa.Column("notified_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("window_start_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("window_end_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("rounds_analyzed", sa.Integer(), nullable=False, server_default="0"),
        sa.Column(
            "evaluated_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.func.now(),
        ),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["couple_id"], ["couples.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        "ix_relationship_evaluations_couple_id",
        "relationship_evaluations",
        ["couple_id"],
    )
    op.create_index(
        "ix_relationship_evaluations_couple_evaluated",
        "relationship_evaluations",
        ["couple_id", "evaluated_at"],
    )

    op.create_table(
        "conflict_analyses",
        sa.Column("id", sa.String(length=36), nullable=False),
        sa.Column("couple_id", sa.String(length=36), nullable=False),
        sa.Column("requester_user_id", sa.String(length=36), nullable=False),
        sa.Column("evaluation_id", sa.String(length=36), nullable=True),
        sa.Column(
            "sufficient_evidence",
            sa.Boolean(),
            nullable=False,
            server_default=sa.true(),
        ),
        sa.Column("evidence_gap_reason", sa.Text(), nullable=True),
        sa.Column("analysis_payload", json_type, nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.func.now(),
        ),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["couple_id"], ["couples.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(
            ["evaluation_id"],
            ["relationship_evaluations.id"],
            ondelete="SET NULL",
        ),
        sa.ForeignKeyConstraint(["requester_user_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_conflict_analyses_couple_id", "conflict_analyses", ["couple_id"])
    op.create_index(
        "ix_conflict_analyses_requester_user_id",
        "conflict_analyses",
        ["requester_user_id"],
    )
    op.create_index(
        "ix_conflict_analyses_requester_created",
        "conflict_analyses",
        ["requester_user_id", "created_at"],
    )

    op.create_table(
        "user_private_memories",
        sa.Column("id", sa.String(length=36), nullable=False),
        sa.Column("user_id", sa.String(length=36), nullable=False),
        sa.Column("category", sa.String(length=32), nullable=False),
        sa.Column("summary", sa.String(length=240), nullable=False),
        sa.Column("confidence", sa.Float(), nullable=False, server_default="0.8"),
        sa.Column(
            "last_confirmed_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.func.now(),
        ),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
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
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        "ix_user_private_memories_user_id",
        "user_private_memories",
        ["user_id"],
    )
    op.create_index(
        "ix_user_private_memories_user_expires",
        "user_private_memories",
        ["user_id", "expires_at"],
    )


def downgrade() -> None:
    op.drop_index("ix_user_private_memories_user_expires", table_name="user_private_memories")
    op.drop_index("ix_user_private_memories_user_id", table_name="user_private_memories")
    op.drop_table("user_private_memories")

    op.drop_index("ix_conflict_analyses_requester_created", table_name="conflict_analyses")
    op.drop_index("ix_conflict_analyses_requester_user_id", table_name="conflict_analyses")
    op.drop_index("ix_conflict_analyses_couple_id", table_name="conflict_analyses")
    op.drop_table("conflict_analyses")

    op.drop_index(
        "ix_relationship_evaluations_couple_evaluated",
        table_name="relationship_evaluations",
    )
    op.drop_index(
        "ix_relationship_evaluations_couple_id",
        table_name="relationship_evaluations",
    )
    op.drop_table("relationship_evaluations")

    op.drop_column("couple_members", "monitoring_consent_at")
    op.drop_column("couples", "retention_expires_at")
    op.drop_column("couples", "unlinked_at")
