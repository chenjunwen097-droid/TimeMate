"""Read-only MaMai trace admin API.

Token-gated with X-Trace-Admin-Token against env TRACE_ADMIN_TOKEN
(constant-time compare). Unconfigured or wrong token answers 404 so the
endpoint does not advertise itself. Responses carry only the already
redacted metrics/spans stored by guard.save(); raw user ids and message
bodies are never returned. Private-vent content never enters traces.
"""

import hmac
import os

from .accounts import HTTPException, check, json
from .db import one, rows

RETENTION_SECONDS = 7776000  # 90 days, matches guard.save()
MAX_LIMIT = 100
SCAN_LIMIT = 1000


def _authorize(headers):
    expected = os.getenv("TRACE_ADMIN_TOKEN", "")
    provided = headers.get("x-trace-admin-token", "") or ""
    check(
        bool(expected) and hmac.compare_digest(provided, expected),
        404,
        "Not found",
    )


def _public(row):
    try:
        metrics = json.loads(row["metrics"])
    except (TypeError, ValueError):
        metrics = {}
    return dict(
        id=row["id"],
        created_at=(row["expires_at"] or 0) - RETENTION_SECONDS,
        expires_at=row["expires_at"],
        metrics=metrics,
    )


def trace_admin(path, headers, query):
    """path is 'internal/traces' or 'internal/traces/{id}' (GET only)."""
    _authorize(headers)
    rest = path[len("internal/traces"):]
    if rest.startswith("/") and rest[1:]:
        trace_id = rest[1:]
        check("/" not in trace_id, 404, "Not found")
        row = one(
            "select id,metrics,expires_at from mamai_traces where id=?", trace_id
        )
        check(row, 404, "Not found")
        out = _public(row)
        spans = []
        for span in rows(
            "select metrics from mamai_trace_spans where trace_id=?", trace_id
        ):
            try:
                spans.append(json.loads(span["metrics"]))
            except (TypeError, ValueError):
                continue
        out["spans"] = spans
        return out
    check(rest in ("", "/"), 404, "Not found")
    try:
        limit = int(query.get("limit", 50))
        offset = int(query.get("offset", 0))
    except (TypeError, ValueError):
        raise HTTPException(422, "Malformed request")
    limit = max(1, min(MAX_LIMIT, limit))
    offset = max(0, offset)
    scene = query.get("scene") or None
    role = query.get("role") or None
    recent = rows(
        "select id,metrics,expires_at from mamai_traces "
        "order by expires_at desc,id desc limit ?",
        SCAN_LIMIT,
    )
    items = [_public(row) for row in recent]
    if scene:
        items = [t for t in items if t["metrics"].get("scene_type") == scene]
    if role:
        items = [t for t in items if t["metrics"].get("role_mode") == role]
    return dict(
        traces=items[offset:offset + limit],
        limit=limit,
        offset=offset,
        scanned=len(recent),
        source="mamai_traces",
    )
