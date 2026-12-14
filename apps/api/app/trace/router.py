"""Internal read-only trace query API for offline evaluation from the VM.

Auth: shared admin token header (TIMEMATE_TRACE_ADMIN_TOKEN). When the token
is unset the endpoints return 404, so production exposes nothing by default.
"""

from __future__ import annotations

import hmac
from typing import Any

from fastapi import APIRouter, Header, HTTPException, Query, Request
from sqlalchemy import select

from app.models.trace import MaMaiTrace, MaMaiTraceSpan

router = APIRouter(tags=["internal-trace"])


def _require_admin(request: Request, token: str | None) -> None:
    expected = getattr(request.app.state.settings, "trace_admin_token", None)
    if not expected:
        raise HTTPException(status_code=404, detail="Not found")
    if not token or not hmac.compare_digest(token, expected):
        raise HTTPException(status_code=401, detail="Invalid admin token")


def _trace_payload(trace: MaMaiTrace, spans: list[MaMaiTraceSpan] | None = None) -> dict[str, Any]:
    payload: dict[str, Any] = {
        "id": trace.id,
        "scene_type": trace.scene_type,
        "skill": trace.skill,
        "prompt_version": trace.prompt_version,
        "status": trace.status,
        "provider": trace.provider,
        "model": trace.model,
        "degraded": trace.degraded,
        "safety_triggered": trace.safety_triggered,
        "input_redacted": trace.input_redacted,
        "output_redacted": trace.output_redacted,
        "asr_ms": trace.asr_ms,
        "ttft_ms": trace.ttft_ms,
        "generation_ms": trace.generation_ms,
        "total_ms": trace.total_ms,
        "prompt_tokens": trace.prompt_tokens,
        "completion_tokens": trace.completion_tokens,
        "total_tokens": trace.total_tokens,
        "rag_cards": trace.rag_cards_json,
        "memory_refs": trace.memory_refs_json,
        "guardrail_hits": trace.guardrail_hits_json,
        "relationship_events": trace.relationship_events_json,
        "structured_output": trace.structured_output_json,
        "error_type": trace.error_type,
        "created_at": trace.created_at.isoformat() if trace.created_at else None,
    }
    if spans is not None:
        payload["spans"] = [
            {
                "kind": s.kind,
                "name": s.name,
                "provider": s.provider,
                "model": s.model,
                "status": s.status,
                "latency_ms": s.latency_ms,
                "ttft_ms": s.ttft_ms,
                "prompt_tokens": s.prompt_tokens,
                "completion_tokens": s.completion_tokens,
                "detail": s.detail_json,
            }
            for s in spans
        ]
    return payload


@router.get("/internal/traces")
def list_traces(
    request: Request,
    x_trace_admin_token: str | None = Header(default=None),
    scene_type: str | None = None,
    prompt_version: str | None = None,
    anomaly_only: bool = False,
    limit: int = Query(default=50, ge=1, le=500),
) -> dict[str, Any]:
    """List traces; anomaly_only = degraded/guardrail/safety/error (抽检入口)."""
    _require_admin(request, x_trace_admin_token)
    factory = request.app.state.session_factory
    with factory() as session:
        stmt = select(MaMaiTrace).order_by(MaMaiTrace.created_at.desc()).limit(limit)
        if scene_type:
            stmt = stmt.where(MaMaiTrace.scene_type == scene_type)
        if prompt_version:
            stmt = stmt.where(MaMaiTrace.prompt_version == prompt_version)
        if anomaly_only:
            stmt = stmt.where(
                (MaMaiTrace.degraded.is_(True))
                | (MaMaiTrace.safety_triggered.is_(True))
                | (MaMaiTrace.status != "ok")
            )
        traces = session.scalars(stmt).all()
        items = [_trace_payload(t) for t in traces]
        if anomaly_only:
            items = [
                i
                for i in items
                if i["guardrail_hits"]
                or i["degraded"]
                or i["safety_triggered"]
                or i["status"] != "ok"
            ]
    return {"items": items, "count": len(items)}


@router.get("/internal/traces/{trace_id}")
def get_trace(
    trace_id: str,
    request: Request,
    x_trace_admin_token: str | None = Header(default=None),
) -> dict[str, Any]:
    _require_admin(request, x_trace_admin_token)
    factory = request.app.state.session_factory
    with factory() as session:
        trace = session.get(MaMaiTrace, trace_id)
        if trace is None:
            raise HTTPException(status_code=404, detail="Trace not found")
        spans = session.scalars(
            select(MaMaiTraceSpan)
            .where(MaMaiTraceSpan.trace_id == trace_id)
            .order_by(MaMaiTraceSpan.created_at)
        ).all()
        return _trace_payload(trace, list(spans))
