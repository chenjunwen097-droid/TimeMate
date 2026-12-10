"""Create doll light state, binding and miss event tables.

Revision ID: 0021_doll_light_tables
Revises: 0020_drop_partner_status
Create Date: 2026-12-11
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0021_doll_light_tables"
down_revision: str | None = "0020_drop_partner_status"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "doll_light_states",
        sa.Column("user_id", sa.String(length=36), nullable=False),
        sa.Column("state", sa.String(length=16), nullable=True),
        sa.Column(
            "dnd_enabled",
            sa.Boolean(),
            server_default=sa.false(),
            nullable=False,
        ),
        sa.Column(
            "brightness_percent",
            sa.Integer(),
            server_default="68",
            nullable=False,
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("CURRENT_TIMESTAMP"),
            nullable=False,
        ),
        sa.Column("heartbeat_at", sa.DateTime(timezone=True), nullable=True),
        sa.CheckConstraint(
            "state IS NULL OR state IN ('home', 'out', 'presleep', 'sleep')",
            name="ck_doll_light_states_state",
        ),
        sa.CheckConstraint(
            "brightness_percent BETWEEN 10 AND 100",
            name="ck_doll_light_states_brightness_percent",
        ),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("user_id"),
    )
    op.create_table(
        "doll_bindings",
        sa.Column("user_id", sa.String(length=36), nullable=False),
        sa.Column(
            "bound",
            sa.Boolean(),
            server_default=sa.false(),
            nullable=False,
        ),
        sa.Column("bound_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("device_label", sa.String(length=64), nullable=True),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("user_id"),
    )
    op.create_table(
        "doll_miss_events",
        sa.Column("id", sa.String(length=36), nullable=False),
        sa.Column("sender_user_id", sa.String(length=36), nullable=False),
        sa.Column("couple_id", sa.String(length=36), nullable=False),
        sa.Column("status", sa.String(length=16), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("CURRENT_TIMESTAMP"),
            nullable=False,
        ),
        sa.Column("acknowledged_at", sa.DateTime(timezone=True), nullable=True),
        sa.CheckConstraint(
            "status IN ('live', 'stored', 'expired')",
            name="ck_doll_miss_events_status",
        ),
        sa.ForeignKeyConstraint(["couple_id"], ["couples.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["sender_user_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        "ix_doll_miss_events_sender_user_id",
        "doll_miss_events",
        ["sender_user_id"],
    )
    op.create_index(
        "ix_doll_miss_events_couple_id",
        "doll_miss_events",
        ["couple_id"],
    )


def downgrade() -> None:
    op.drop_index("ix_doll_miss_events_couple_id", table_name="doll_miss_events")
    op.drop_index("ix_doll_miss_events_sender_user_id", table_name="doll_miss_events")
    op.drop_table("doll_miss_events")
    op.drop_table("doll_bindings")
    op.drop_table("doll_light_states")
