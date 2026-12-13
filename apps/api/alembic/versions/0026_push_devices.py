"""Create push_devices for JPush registration ids.

Revision ID: 0026_push_devices
Revises: 0025_mamai_client_request
Create Date: 2026-12-13

Note: feat/account-capsule-miss also has a 0026; whichever merges second
must renumber its migration on top of the other.
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0026_push_devices"
down_revision: str | None = "0025_mamai_client_request"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "push_devices",
        sa.Column("id", sa.String(length=36), nullable=False),
        sa.Column("user_id", sa.String(length=36), nullable=False),
        sa.Column("registration_id", sa.String(length=128), nullable=False),
        sa.Column("platform", sa.String(length=16), nullable=False),
        sa.Column("enabled", sa.Boolean(), server_default=sa.true(), nullable=False),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
        sa.Column(
            "updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
        sa.Column("last_seen_at", sa.DateTime(timezone=True), nullable=True),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("registration_id"),
    )
    op.create_index("ix_push_devices_user_id", "push_devices", ["user_id"])
    op.create_index(
        "ix_push_devices_registration_id", "push_devices", ["registration_id"], unique=True
    )
    op.create_index("ix_push_devices_user_enabled", "push_devices", ["user_id", "enabled"])


def downgrade() -> None:
    op.drop_index("ix_push_devices_user_enabled", table_name="push_devices")
    op.drop_index("ix_push_devices_registration_id", table_name="push_devices")
    op.drop_index("ix_push_devices_user_id", table_name="push_devices")
    op.drop_table("push_devices")
