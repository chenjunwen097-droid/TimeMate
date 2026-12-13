"""Structured JSON logging + request-id propagation (I26).

Log lines are single-line JSON objects on stdout. Private content (chat,
private-vent text, prompts, tokens) must never be logged; only metadata
such as event names, ids, status, latency and token counts.
"""

from __future__ import annotations

import json
import logging
import re
import time
import uuid
from contextvars import ContextVar

from starlette.types import ASGIApp, Receive, Scope, Send

request_id_var: ContextVar[str | None] = ContextVar("request_id", default=None)

_SAFE_REQUEST_ID = re.compile(r"^[A-Za-z0-9._-]{1,64}$")
_configured = False


class JsonFormatter(logging.Formatter):
    def format(self, record: logging.LogRecord) -> str:
        message = record.getMessage()
        if message.startswith("{"):
            # Already a structured event payload; merge level/request context.
            try:
                payload = json.loads(message)
            except json.JSONDecodeError:
                payload = {"event": "log", "message": message}
        else:
            payload = {"event": "log", "message": message}
        payload.setdefault("level", record.levelname)
        payload.setdefault("logger", record.name)
        request_id = request_id_var.get()
        if request_id:
            payload.setdefault("request_id", request_id)
        if record.exc_info and record.exc_info[0] is not None:
            payload["exception"] = self.formatException(record.exc_info)
        return json.dumps(payload, ensure_ascii=False)


def configure_logging(level: str = "INFO") -> None:
    global _configured
    if _configured:
        return
    handler = logging.StreamHandler()
    handler.setFormatter(JsonFormatter())
    root = logging.getLogger()
    root.handlers = [handler]
    root.setLevel(level.upper())
    _configured = True


def log_event(logger: logging.Logger, event: str, **fields: object) -> None:
    payload: dict[str, object] = {"event": event, **fields}
    request_id = request_id_var.get()
    if request_id:
        payload.setdefault("request_id", request_id)
    logger.info(json.dumps(payload, ensure_ascii=False))


class RequestIdMiddleware:
    """Assign/propagate X-Request-ID and emit one structured access log."""

    def __init__(self, app: ASGIApp) -> None:
        self.app = app
        self.logger = logging.getLogger("app.http")

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] not in ("http", "websocket"):
            await self.app(scope, receive, send)
            return
        headers = dict(scope.get("headers") or [])
        incoming = headers.get(b"x-request-id", b"").decode("latin-1").strip()
        request_id = incoming if _SAFE_REQUEST_ID.match(incoming) else uuid.uuid4().hex
        token = request_id_var.set(request_id)
        started = time.perf_counter()
        status_holder: dict[str, int] = {}

        async def send_with_request_id(message) -> None:
            if message["type"] == "http.response.start":
                status_holder["status"] = message["status"]
                response_headers = list(message.get("headers") or [])
                response_headers.append((b"x-request-id", request_id.encode()))
                message = {**message, "headers": response_headers}
            await send(message)

        try:
            await self.app(scope, receive, send_with_request_id)
        finally:
            if scope["type"] == "http":
                log_event(
                    self.logger,
                    "http_request",
                    request_id=request_id,
                    method=scope.get("method"),
                    path=scope.get("path"),
                    status=status_holder.get("status"),
                    duration_ms=round((time.perf_counter() - started) * 1000, 1),
                )
            request_id_var.reset(token)
