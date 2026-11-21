from __future__ import annotations

from datetime import UTC, datetime
from typing import Any
from uuid import uuid4

import sqlalchemy as sa
from sqlalchemy import Boolean, DateTime, Float, ForeignKey, Index, Integer, String, Text, func
from sqlalchemy.dialects import postgresql
from sqlalchemy.orm import Mapped, mapped_column

from app.db import Base

_JSON_VARIANT = sa.JSON().with_variant(postgresql.JSONB(), "postgresql")


class RelationshipEvaluation(Base):
    """L3 Couple Communication State Timeline entry (strictly no Private Vent content)."""

    __tablename__ = "relationship_evaluations"
    __table_args__ = (
        Index("ix_relationship_evaluations_couple_evaluated", "couple_id", "evaluated_at"),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid4()))
    couple_id: Mapped[str] = mapped_column(
        String(36),
        ForeignKey("couples.id", ondelete="CASCADE"),
        index=True,
    )
    state: Mapped[str] = mapped_column(String(24))
    confidence: Mapped[float] = mapped_column(Float, default=0.0)
    signals: Mapped[list[str]] = mapped_column(_JSON_VARIANT, default=list)
    rolling_summary: Mapped[str] = mapped_column(Text)
    should_notify: Mapped[bool] = mapped_column(
        Boolean,
        default=False,
        server_default=sa.false(),
    )
    notified_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    window_start_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    window_end_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    rounds_analyzed: Mapped[int] = mapped_column(Integer, default=0, server_default="0")
    evaluated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(UTC),
        server_default=func.now(),
    )
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))


class ConflictAnalysis(Base):
    """Private on-demand L2 Conflict Analysis visible only to requester_user_id (ADR-0005)."""

    __tablename__ = "conflict_analyses"
    __table_args__ = (
        Index("ix_conflict_analyses_requester_created", "requester_user_id", "created_at"),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid4()))
    couple_id: Mapped[str] = mapped_column(
        String(36),
        ForeignKey("couples.id", ondelete="CASCADE"),
        index=True,
    )
    requester_user_id: Mapped[str] = mapped_column(
        String(36),
        ForeignKey("users.id", ondelete="CASCADE"),
        index=True,
    )
    evaluation_id: Mapped[str | None] = mapped_column(
        String(36),
        ForeignKey("relationship_evaluations.id", ondelete="SET NULL"),
        nullable=True,
    )
    sufficient_evidence: Mapped[bool] = mapped_column(
        Boolean,
        default=True,
        server_default=sa.true(),
    )
    evidence_gap_reason: Mapped[str | None] = mapped_column(Text, nullable=True)
    analysis_payload: Mapped[dict[str, Any] | None] = mapped_column(_JSON_VARIANT, nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(UTC),
        server_default=func.now(),
    )
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))


class UserPrivateMemory(Base):
    """L2 Private Profile Memory isolated per user_id with 60-day TTL (ADR-0010/0012)."""

    __tablename__ = "user_private_memories"
    __table_args__ = (Index("ix_user_private_memories_user_expires", "user_id", "expires_at"),)

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid4()))
    user_id: Mapped[str] = mapped_column(
        String(36),
        ForeignKey("users.id", ondelete="CASCADE"),
        index=True,
    )
    category: Mapped[str] = mapped_column(String(32))
    summary: Mapped[str] = mapped_column(String(240))
    confidence: Mapped[float] = mapped_column(Float, default=0.8)
    last_confirmed_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(UTC),
        server_default=func.now(),
    )
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(UTC),
        server_default=func.now(),
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(UTC),
        server_default=func.now(),
        onupdate=lambda: datetime.now(UTC),
    )
