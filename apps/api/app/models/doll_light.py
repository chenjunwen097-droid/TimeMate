from __future__ import annotations

from datetime import UTC, datetime
from uuid import uuid4

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    String,
    false,
    func,
)
from sqlalchemy.orm import Mapped, mapped_column

from app.db import Base

DOLL_LIGHT_STATES = ("home", "out", "presleep", "sleep")
DOLL_MISS_STATUSES = ("live", "stored", "expired")


class DollLightState(Base):
    __tablename__ = "doll_light_states"
    __table_args__ = (
        CheckConstraint(
            "state IS NULL OR state IN ('home', 'out', 'presleep', 'sleep')",
            name="ck_doll_light_states_state",
        ),
        CheckConstraint(
            "brightness_percent BETWEEN 10 AND 100",
            name="ck_doll_light_states_brightness_percent",
        ),
    )

    user_id: Mapped[str] = mapped_column(
        String(36),
        ForeignKey("users.id", ondelete="CASCADE"),
        primary_key=True,
    )
    # Null until the user first picks a true state; dnd/brightness/heartbeat
    # rows may exist before that. miss/lost/idle/dnd never enter this table.
    state: Mapped[str | None] = mapped_column(String(16), nullable=True)
    dnd_enabled: Mapped[bool] = mapped_column(
        Boolean,
        default=False,
        server_default=false(),
        nullable=False,
    )
    brightness_percent: Mapped[int] = mapped_column(
        Integer,
        default=68,
        server_default="68",
        nullable=False,
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(UTC),
        server_default=func.now(),
        nullable=False,
    )
    heartbeat_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True),
        nullable=True,
    )


class DollBinding(Base):
    __tablename__ = "doll_bindings"

    user_id: Mapped[str] = mapped_column(
        String(36),
        ForeignKey("users.id", ondelete="CASCADE"),
        primary_key=True,
    )
    bound: Mapped[bool] = mapped_column(
        Boolean,
        default=False,
        server_default=false(),
        nullable=False,
    )
    bound_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True),
        nullable=True,
    )
    device_label: Mapped[str | None] = mapped_column(String(64), nullable=True)


class DollMissEvent(Base):
    __tablename__ = "doll_miss_events"
    __table_args__ = (
        CheckConstraint(
            "status IN ('live', 'stored', 'expired')",
            name="ck_doll_miss_events_status",
        ),
        Index(
            "ix_doll_miss_couple_sender_ack_created",
            "couple_id",
            "sender_user_id",
            "acknowledged_at",
            "created_at",
        ),
        Index("ix_doll_miss_sender_created", "sender_user_id", "created_at"),
    )

    id: Mapped[str] = mapped_column(
        String(36),
        primary_key=True,
        default=lambda: str(uuid4()),
    )
    sender_user_id: Mapped[str] = mapped_column(
        String(36),
        ForeignKey("users.id", ondelete="CASCADE"),
        index=True,
    )
    couple_id: Mapped[str] = mapped_column(
        String(36),
        ForeignKey("couples.id", ondelete="CASCADE"),
        index=True,
    )
    status: Mapped[str] = mapped_column(String(16), default="live", nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(UTC),
        server_default=func.now(),
        nullable=False,
    )
    acknowledged_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True),
        nullable=True,
    )
