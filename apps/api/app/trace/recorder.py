"""MaMai trace recorder: context-local collection, fail-open persistence.

Red lines:
- Private Vent scenes are excluded here, at the single choke point, so no
  caller can accidentally trace them.
- Identifiers are salted hashes; free text is redacted and truncated.
- Persistence failures never break the user-facing reply.
"""

from __future__ import annotations

import hashlib
import logging
import re
import time
from collections.abc import Iterator
from contextlib import contextmanager
from contextvars import ContextVar
from dataclasses import dataclass, field
from datetime import UTC, datetime
from typing import Any
from uuid import uuid4

from sqlalchemy.orm import Session, sessionmaker

from app.models.trace import MaMaiTrace, MaMaiTraceSpan

logger = logging.getLogger(__name__)

EXCLUDED_SCENES = frozenset({"private_vent", "private-vent", "private_vent_reflection"})
EXCLUDED_SKILLS = frozenset({"private-vent-reflection"})

_EMAIL_RE = re.compile(r"[\w.+-]+@[\w-]+\.[\w.]+")
_PHONE_RE = re.compile(r"(?<!\d)1[3-9]\d{9}(?!\d)")
_LONG_DIGITS_RE = re.compile(r"(?<!\d)\d{12,}(?!\d)")
_MAX_TEXT = 2000


def redact_text(text: str | None) -> str | None:
    if not text:
        return None
    out = _EMAIL_RE.sub("[邮箱]", text)
    out = _PHONE_RE.sub("[手机号]", out)
    out = _LONG_DIGITS_RE.sub("[长数字]", out)
    return out[:_MAX_TEXT]


def hash_identifier(value: str | None, *, salt: str = "timemate-trace") -> str | None:
    if not value:
        return None
    return hashlib.sha256(f"{salt}:{value}".encode()).hexdigest()


def prompt_version_for(skill: str) -> str:
    """Content-addressed prompt version: changes iff constitution/instructions change."""
    try:
        from app.ai.context import SHARED_SAFETY_CONSTITUTION
        from app.ai.skills import SKILL_REGISTRY

        spec = SKILL_REGISTRY.get(skill)
        payload = SHARED_SAFETY_CONSTITUTION + "\n" + (spec.instructions if spec else "")
    except Exception:  # pragma: no cover - defensive
        payload = skill
    digest = hashlib.sha256(payload.encode()).hexdigest()[:12]
    return f"{skill}@{digest}"


@dataclass
class SpanData:
    kind: str
    name: str
    provider: str | None = None
    model: str | None = None
    status: str = "ok"
    latency_ms: float | None = None
    ttft_ms: float | None = None
    prompt_tokens: int = 0
    completion_tokens: int = 0
    detail: dict[str, Any] = field(default_factory=dict)


@dataclass
class TraceContext:
    trace_id: str
    scene_type: str
    skill: str
    prompt_version: str
    user_hash: str | None = None
    couple_hash: str | None = None
    input_redacted: str | None = None
    output_redacted: str | None = None
    provider: str | None = None
    model: str | None = None
    degraded: bool = False
    safety_triggered: bool = False
    asr_ms: float | None = None
    rag_cards: list[dict[str, Any]] = field(default_factory=list)
    memory_refs: list[dict[str, Any]] = field(default_factory=list)
    guardrail_hits: list[str] = field(default_factory=list)
    relationship_events: list[dict[str, Any]] = field(default_factory=list)
    structured_output: dict[str, Any] = field(default_factory=dict)
    spans: list[SpanData] = field(default_factory=list)
    started_perf: float = field(default_factory=time.perf_counter)
    created_at: datetime = field(default_factory=lambda: datetime.now(UTC))

    def record_span(self, **kwargs: Any) -> None:
        self.spans.append(SpanData(**kwargs))

    def set_output(
        self,
        text: str | None,
        *,
        provider: str | None = None,
        model: str | None = None,
        degraded: bool | None = None,
        safety_triggered: bool | None = None,
    ) -> None:
        self.output_redacted = redact_text(text)
        if provider:
            self.provider = provider
        if model:
            self.model = model
        if degraded is not None:
            self.degraded = degraded
        if safety_triggered is not None:
            self.safety_triggered = safety_triggered

    def set_rag_cards(self, cards: list[dict[str, Any]]) -> None:
        self.rag_cards = cards

    def add_guardrail_hit(self, hit: str) -> None:
        if hit not in self.guardrail_hits:
            self.guardrail_hits.append(hit)

    def add_relationship_event(self, event: dict[str, Any]) -> None:
        self.relationship_events.append(event)


_current: ContextVar[TraceContext | None] = ContextVar("mamai_trace", default=None)


def current_trace() -> TraceContext | None:
    return _current.get()


def record_span_if_tracing(**kwargs: Any) -> None:
    ctx = _current.get()
    if ctx is not None:
        ctx.record_span(**kwargs)


class TraceRecorder:
    def __init__(
        self,
        *,
        session_factory: sessionmaker[Session] | None = None,
        enabled: bool = True,
    ) -> None:
        self.session_factory = session_factory
        self.enabled = enabled

    @contextmanager
    def trace(
        self,
        *,
        scene_type: str,
        skill: str,
        user_id: str | None = None,
        couple_id: str | None = None,
        input_text: str | None = None,
        prompt_version: str | None = None,
    ) -> Iterator[TraceContext | None]:
        if (
            not self.enabled
            or scene_type in EXCLUDED_SCENES
            or skill in EXCLUDED_SKILLS
            or _current.get() is not None  # nested call joins the outer trace
        ):
            yield _current.get() if scene_type not in EXCLUDED_SCENES else None
            return
        ctx = TraceContext(
            trace_id=str(uuid4()),
            scene_type=scene_type,
            skill=skill,
            prompt_version=prompt_version or prompt_version_for(skill),
            user_hash=hash_identifier(user_id),
            couple_hash=hash_identifier(couple_id),
            input_redacted=redact_text(input_text),
        )
        token = _current.set(ctx)
        status = "ok"
        error_type: str | None = None
        try:
            yield ctx
        except Exception as exc:
            status = "error"
            error_type = type(exc).__name__
            raise
        finally:
            try:
                _current.reset(token)
            except ValueError:
                # Streaming generators may resume in a different context.
                _current.set(None)
            self._persist(ctx, status=status, error_type=error_type)

    def _persist(self, ctx: TraceContext, *, status: str, error_type: str | None) -> None:
        if self.session_factory is None:
            return
        try:
            total_ms = (time.perf_counter() - ctx.started_perf) * 1000
            llm_spans = [s for s in ctx.spans if s.kind == "llm"]
            prompt_tokens = sum(s.prompt_tokens for s in ctx.spans)
            completion_tokens = sum(s.completion_tokens for s in ctx.spans)
            ttft = next((s.ttft_ms for s in llm_spans if s.ttft_ms is not None), None)
            generation = sum(s.latency_ms or 0 for s in llm_spans) or None
            with self.session_factory() as session:
                session.add(
                    MaMaiTrace(
                        id=ctx.trace_id,
                        scene_type=ctx.scene_type,
                        skill=ctx.skill,
                        prompt_version=ctx.prompt_version,
                        status=status,
                        user_hash=ctx.user_hash,
                        couple_hash=ctx.couple_hash,
                        provider=ctx.provider,
                        model=ctx.model,
                        degraded=ctx.degraded,
                        safety_triggered=ctx.safety_triggered,
                        input_redacted=ctx.input_redacted,
                        output_redacted=ctx.output_redacted,
                        asr_ms=ctx.asr_ms,
                        ttft_ms=ttft,
                        generation_ms=generation,
                        total_ms=round(total_ms, 1),
                        prompt_tokens=prompt_tokens,
                        completion_tokens=completion_tokens,
                        total_tokens=prompt_tokens + completion_tokens,
                        rag_cards_json=ctx.rag_cards,
                        memory_refs_json=ctx.memory_refs,
                        guardrail_hits_json=ctx.guardrail_hits,
                        relationship_events_json=ctx.relationship_events,
                        structured_output_json=ctx.structured_output,
                        error_type=error_type,
                        created_at=ctx.created_at,
                    )
                )
                for span in ctx.spans:
                    session.add(
                        MaMaiTraceSpan(
                            trace_id=ctx.trace_id,
                            kind=span.kind,
                            name=span.name,
                            provider=span.provider,
                            model=span.model,
                            status=span.status,
                            latency_ms=span.latency_ms,
                            ttft_ms=span.ttft_ms,
                            prompt_tokens=span.prompt_tokens,
                            completion_tokens=span.completion_tokens,
                            detail_json=span.detail,
                        )
                    )
                session.commit()
        except Exception:
            logger.warning("MaMai trace persist failed (ignored)", exc_info=True)
