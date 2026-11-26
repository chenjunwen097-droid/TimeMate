from __future__ import annotations

from datetime import UTC, datetime
from uuid import uuid4

from sqlalchemy import DateTime, ForeignKey, Index, Integer, String, func
from sqlalchemy.orm import Mapped, mapped_column

from app.db import Base


class CoupleRoomState(Base):
    __tablename__ = "couple_room_states"

    couple_id: Mapped[str] = mapped_column(
        String(36),
        ForeignKey("couples.id", ondelete="CASCADE"),
        primary_key=True,
    )
    atmosphere: Mapped[str] = mapped_column(String(24), default="auto", nullable=False)
    lamp_lit_by_user_id: Mapped[str | None] = mapped_column(
        String(36),
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )
    lamp_lit_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(UTC),
        server_default=func.now(),
        nullable=False,
    )


class RoomDarkroomPrint(Base):
    __tablename__ = "room_darkroom_prints"
    __table_args__ = (
        Index(
            "ix_room_darkroom_prints_couple_created",
            "couple_id",
            "created_at",
        ),
    )

    id: Mapped[str] = mapped_column(
        String(36),
        primary_key=True,
        default=lambda: str(uuid4()),
    )
    couple_id: Mapped[str] = mapped_column(
        String(36),
        ForeignKey("couples.id", ondelete="CASCADE"),
        index=True,
        nullable=False,
    )
    created_by_user_id: Mapped[str] = mapped_column(
        String(36),
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
    )
    source_type: Mapped[str] = mapped_column(String(24), nullable=False)
    source_id: Mapped[str | None] = mapped_column(String(64), nullable=True)
    photo_object_key: Mapped[str] = mapped_column(String(500), nullable=False)
    negative_object_key: Mapped[str | None] = mapped_column(String(500), nullable=True)
    caption: Mapped[str] = mapped_column(String(200), default="", nullable=False)
    mood_key: Mapped[str | None] = mapped_column(String(24), nullable=True)
    captured_date: Mapped[str] = mapped_column(String(16), nullable=False)
    wall_slot_index: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(UTC),
        server_default=func.now(),
        nullable=False,
    )
