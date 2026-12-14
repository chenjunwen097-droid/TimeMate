from __future__ import annotations

from datetime import UTC, datetime
from typing import Any
from uuid import uuid4

import sqlalchemy as sa
from sqlalchemy import Boolean, DateTime, Float, ForeignKey, Index, Integer, String, func
from sqlalchemy.dialects import postgresql
from sqlalchemy.orm import Mapped, mapped_column

from app.db import Base

_JSON_VARIANT = sa.JSON().with_variant(postgresql.JSONB(), "postgresql")


class MaMaiTrace(Base):
    """One MaMai request trace for offline evaluation (benchmark layer 2).

    Privacy: Private Vent never writes here (enforced in app.trace.recorder).
    Identifiers are hashed, free text is redacted + truncated before storage.
    """

    __tablename__ = "mamai_traces"
    __table_args__ = (
        Index("ix_mamai_traces_scene_created", "scene_type", "created_at"),
        Index("ix_mamai_traces_prompt_version", "prompt_version"),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid4()))
    scene_type: Mapped[str] = mapped_column(String(48), index=True)
    skill: Mapped[str] = mapped_column(String(64), index=True)
    prompt_version: Mapped[str] = mapped_column(String(64))
    status: Mapped[str] = mapped_column(String(24), default="ok")
    user_hash: Mapped[str | None] = mapped_column(String(64), nullable=True, index=True)
    couple_hash: Mapped[str | None] = mapped_column(String(64), nullable=True)
    provider: Mapped[str | None] = mapped_column(String(48), nullable=True)
    model: Mapped[str | None] = mapped_column(String(96), nullable=True)
    degraded: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    safety_triggered: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    input_redacted: Mapped[str | None] = mapped_column(sa.Text, nullable=True)
    output_redacted: Mapped[str | None] = mapped_column(sa.Text, nullable=True)
    # Latency split (ms): ASR / time-to-first-token / full generation / total.
    asr_ms: Mapped[float | None] = mapped_column(Float, nullable=True)
    ttft_ms: Mapped[float | None] = mapped_column(Float, nullable=True)
    generation_ms: Mapped[float | None] = mapped_column(Float, nullable=True)
    total_ms: Mapped[float | None] = mapped_column(Float, nullable=True)
    prompt_tokens: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    completion_tokens: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    total_tokens: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    cost_estimate: Mapped[float | None] = mapped_column(Float, nullable=True)
    rag_cards_json: Mapped[list[dict[str, Any]]] = mapped_column(_JSON_VARIANT, default=list)
    memory_refs_json: Mapped[list[dict[str, Any]]] = mapped_column(_JSON_VARIANT, default=list)
    guardrail_hits_json: Mapped[list[str]] = mapped_column(_JSON_VARIANT, default=list)
    relationship_events_json: Mapped[list[dict[str, Any]]] = mapped_column(
        _JSON_VARIANT, default=list
    )
    structured_output_json: Mapped[dict[str, Any]] = mapped_column(_JSON_VARIANT, default=dict)
    error_type: Mapped[str | None] = mapped_column(String(96), nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(UTC),
        server_default=func.now(),
        nullable=False,
        index=True,
    )


class MaMaiTraceSpan(Base):
    """One model/tool call inside a trace (waterfall view)."""

    __tablename__ = "mamai_trace_spans"
    __table_args__ = (Index("ix_mamai_trace_spans_trace_kind", "trace_id", "kind"),)

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid4()))
    trace_id: Mapped[str] = mapped_column(
        String(36),
        ForeignKey("mamai_traces.id", ondelete="CASCADE"),
        index=True,
    )
    kind: Mapped[str] = mapped_column(String(32))  # llm | rag | asr | verifier | tool
    name: Mapped[str] = mapped_column(String(96))
    provider: Mapped[str | None] = mapped_column(String(48), nullable=True)
    model: Mapped[str | None] = mapped_column(String(96), nullable=True)
    status: Mapped[str] = mapped_column(String(24), default="ok")
    latency_ms: Mapped[float | None] = mapped_column(Float, nullable=True)
    ttft_ms: Mapped[float | None] = mapped_column(Float, nullable=True)
    prompt_tokens: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    completion_tokens: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    detail_json: Mapped[dict[str, Any]] = mapped_column(_JSON_VARIANT, default=dict)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(UTC),
        server_default=func.now(),
        nullable=False,
    )
