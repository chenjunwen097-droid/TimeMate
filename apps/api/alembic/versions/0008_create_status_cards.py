"""Create temporary Status Card records.

Revision ID: 0008_status_cards
Revises: 0007_understanding_feedback
Create Date: 2026-11-16
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0008_status_cards"
down_revision: str | None = "0007_understanding_feedback"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "status_cards",
        sa.Column("id", sa.String(length=36), nullable=False),
        sa.Column("couple_id", sa.String(length=36), nullable=False),
        sa.Column("owner_id", sa.String(length=36), nullable=False),
        sa.Column("emotion", sa.String(length=24), nullable=False),
        sa.Column("note", sa.String(length=120), nullable=False),
        sa.Column("has_photo", sa.Boolean(), nullable=False),
        sa.Column(
            "published_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("CURRENT_TIMESTAMP"),
            nullable=False,
        ),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["couple_id"], ["couples.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["owner_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_status_cards_couple_id", "status_cards", ["couple_id"])
    op.create_index("ix_status_cards_owner_id", "status_cards", ["owner_id"])
    op.create_index("ix_status_cards_expires_at", "status_cards", ["expires_at"])
    op.create_index(
        "ix_status_cards_couple_published",
        "status_cards",
        ["couple_id", "published_at"],
    )
    op.create_index(
        "ix_status_cards_owner_expires",
        "status_cards",
        ["owner_id", "expires_at"],
    )


def downgrade() -> None:
    op.drop_index("ix_status_cards_owner_expires", table_name="status_cards")
    op.drop_index("ix_status_cards_couple_published", table_name="status_cards")
    op.drop_index("ix_status_cards_expires_at", table_name="status_cards")
    op.drop_index("ix_status_cards_owner_id", table_name="status_cards")
    op.drop_index("ix_status_cards_couple_id", table_name="status_cards")
    op.drop_table("status_cards")
