from __future__ import annotations

import json
from datetime import UTC, datetime
from typing import TYPE_CHECKING
from uuid import uuid4

from sqlalchemy import DateTime, ForeignKey, Index, String, Text, UniqueConstraint, func
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db import Base

if TYPE_CHECKING:
    from app.models.understanding_feedback import UnderstandingFeedback


class Message(Base):
    __tablename__ = "messages"
    __table_args__ = (
        UniqueConstraint(
            "couple_id",
            "sender_id",
            "idempotency_key",
            name="uq_messages_sender_idempotency",
        ),
        Index("ix_messages_couple_created_at", "couple_id", "created_at"),
        Index("ix_messages_couple_created_id", "couple_id", "created_at", "id"),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid4()))
    couple_id: Mapped[str] = mapped_column(
        String(36),
        ForeignKey("couples.id", ondelete="CASCADE"),
        index=True,
    )
    sender_id: Mapped[str] = mapped_column(
        String(36),
        ForeignKey("users.id", ondelete="CASCADE"),
        index=True,
    )
    content: Mapped[str] = mapped_column(Text)
    message_type: Mapped[str] = mapped_column(String(20), default="text", server_default="text")
    metadata_json: Mapped[str] = mapped_column(Text, default="{}", server_default="{}")
    idempotency_key: Mapped[str] = mapped_column(String(128))
    reply_to_id: Mapped[str | None] = mapped_column(
        String(36),
        ForeignKey("messages.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(UTC),
        server_default=func.now(),
    )
    edited_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    recalled_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    favorite_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    memory_removed_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True),
        nullable=True,
    )
    # B8 capsule persistence: recipient-side opened/archived timestamps.
    # Sender only ever sees booleans (weak receipt), never these times.
    capsule_opened_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True),
        nullable=True,
    )
    capsule_archived_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True),
        nullable=True,
    )

    read_events: Mapped[list[MessageRead]] = relationship(
        back_populates="message",
        cascade="all, delete-orphan",
    )
    understanding_feedback: Mapped[UnderstandingFeedback | None] = relationship(
        back_populates="message",
        uselist=False,
        cascade="all, delete-orphan",
    )
    reply_to: Mapped[Message | None] = relationship(
        remote_side="Message.id",
        foreign_keys=[reply_to_id],
        lazy="joined",
    )

    @property
    def capsule_opened(self) -> bool:
        return self.message_type == "capsule" and self.capsule_opened_at is not None

    def capsule_sealed_for(self, viewer_id: str | None) -> bool:
        """Unopened capsule content is sender-only until the recipient
        unseals it (Williams: 拆了之后才能看到里面的文字和语音)."""
        return (
            self.message_type == "capsule"
            and self.capsule_opened_at is None
            and viewer_id != self.sender_id
        )

    @property
    def message_metadata(self) -> dict:
        try:
            value = json.loads(self.metadata_json or "{}")
        except (TypeError, json.JSONDecodeError):
            return {}
        return value if isinstance(value, dict) else {}


class MessageRead(Base):
    __tablename__ = "message_reads"

    message_id: Mapped[str] = mapped_column(
        String(36),
        ForeignKey("messages.id", ondelete="CASCADE"),
        primary_key=True,
    )
    reader_id: Mapped[str] = mapped_column(
        String(36),
        ForeignKey("users.id", ondelete="CASCADE"),
        primary_key=True,
    )
    read_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(UTC),
        server_default=func.now(),
    )

    message: Mapped[Message] = relationship(back_populates="read_events")


class MessageDeletion(Base):
    __tablename__ = "message_deletions"

    message_id: Mapped[str] = mapped_column(
        String(36),
        ForeignKey("messages.id", ondelete="CASCADE"),
        primary_key=True,
    )
    user_id: Mapped[str] = mapped_column(
        String(36),
        ForeignKey("users.id", ondelete="CASCADE"),
        primary_key=True,
    )
    deleted_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(UTC),
        server_default=func.now(),
    )
