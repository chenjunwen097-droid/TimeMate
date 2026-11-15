from __future__ import annotations

from datetime import UTC, datetime
from uuid import uuid4

from sqlalchemy import DateTime, ForeignKey, Index, String, Text, func
from sqlalchemy.orm import Mapped, mapped_column

from app.db import Base


class PrivateVentSession(Base):
    __tablename__ = "private_vent_sessions"
    __table_args__ = (
        Index("ix_private_vent_user_created_at", "user_id", "created_at"),
        Index("ix_private_vent_expires_at", "expires_at"),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid4()))
    user_id: Mapped[str] = mapped_column(
        String(36),
        ForeignKey("users.id", ondelete="CASCADE"),
        index=True,
    )
    source_text: Mapped[str] = mapped_column(Text)
    input_mode: Mapped[str] = mapped_column(String(16), default="text", server_default="text")
    transcript: Mapped[str | None] = mapped_column(Text, nullable=True)
    surface_emotion: Mapped[str] = mapped_column(Text)
    triggering_event: Mapped[str] = mapped_column(Text)
    possible_need: Mapped[str] = mapped_column(Text)
    desired_response: Mapped[str] = mapped_column(Text)
    draft_emotion_only: Mapped[str] = mapped_column(Text)
    draft_need_minimal: Mapped[str] = mapped_column(Text)
    draft_original: Mapped[str] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(UTC),
        server_default=func.now(),
    )
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
