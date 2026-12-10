"""Drop Partner Communication Status records.

Revision ID: 0020_drop_partner_status
Revises: 0019_immersive_room_darkroom
Create Date: 2026-12-10
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0020_drop_partner_status"
down_revision: str | None = "0019_immersive_room_darkroom"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.drop_index(
        "ix_partner_status_couple_expires",
        table_name="partner_communication_statuses",
    )
    op.drop_index(
        "ix_partner_communication_statuses_expires_at",
        table_name="partner_communication_statuses",
    )
    op.drop_index(
        "ix_partner_communication_statuses_couple_id",
        table_name="partner_communication_statuses",
    )
    op.drop_table("partner_communication_statuses")


def downgrade() -> None:
    op.create_table(
        "partner_communication_statuses",
        sa.Column("user_id", sa.String(length=36), nullable=False),
        sa.Column("couple_id", sa.String(length=36), nullable=False),
        sa.Column("kind", sa.String(length=24), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("CURRENT_TIMESTAMP"),
            nullable=False,
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("CURRENT_TIMESTAMP"),
            nullable=False,
        ),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["couple_id"], ["couples.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("user_id"),
    )
    op.create_index(
        "ix_partner_communication_statuses_couple_id",
        "partner_communication_statuses",
        ["couple_id"],
    )
    op.create_index(
        "ix_partner_communication_statuses_expires_at",
        "partner_communication_statuses",
        ["expires_at"],
    )
    op.create_index(
        "ix_partner_status_couple_expires",
        "partner_communication_statuses",
        ["couple_id", "expires_at"],
    )
