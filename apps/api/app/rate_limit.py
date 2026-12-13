"""Redis fixed-window rate limiting with in-memory fallback (B6).

Redis is the shared counter store in production. When Redis is unreachable
the limiter degrades to a per-process in-memory counter instead of failing
open: the API runs a single uvicorn worker (in-process realtime broker), so
the fallback still enforces the same limits for that worker. A short
circuit-breaker avoids paying a connect timeout on every request while
Redis is down.
"""

from __future__ import annotations

import hashlib
import logging
import re
import threading
import time
from dataclasses import dataclass

import redis as redis_lib
from fastapi import Request
from starlette.responses import JSONResponse
from starlette.types import ASGIApp, Receive, Scope, Send

from app.auth.security import TokenError, decode_token
from app.errors import APIError
from app.settings import Settings

logger = logging.getLogger(__name__)

_REDIS_RETRY_COOLDOWN_SECONDS = 30.0


@dataclass(frozen=True)
class RateLimitDecision:
    allowed: bool
    retry_after_seconds: int = 0


class RateLimiter:
    def __init__(self, settings: Settings, redis_client=None) -> None:
        self.settings = settings
        self._redis = redis_client
        self._redis_injected = redis_client is not None
        self._redis_disabled_until = 0.0
        self._memory: dict[str, tuple[int, float]] = {}
        self._lock = threading.Lock()

    # -- public API -------------------------------------------------------

    def hit(self, key: str, *, limit: int, window_seconds: int) -> RateLimitDecision:
        """Count one attempt; allowed while count <= limit."""
        count, retry_after = self._increment(key, window_seconds)
        if count <= limit:
            return RateLimitDecision(allowed=True)
        return RateLimitDecision(allowed=False, retry_after_seconds=max(1, retry_after))

    def peek(self, key: str) -> int:
        client = self._client()
        if client is not None:
            try:
                value = client.get(key)
                return int(value) if value is not None else 0
            except Exception:
                self._disable_redis()
        return self._memory_count(key)

    def retry_after(self, key: str, *, window_seconds: int) -> int:
        client = self._client()
        if client is not None:
            try:
                ttl = client.ttl(key)
                if ttl and ttl > 0:
                    return int(ttl)
            except Exception:
                self._disable_redis()
        with self._lock:
            entry = self._memory.get(key)
            if entry is not None:
                remaining = entry[1] - time.monotonic()
                if remaining > 0:
                    return max(1, int(remaining))
        return window_seconds

    def clear(self, key: str) -> None:
        client = self._client()
        if client is not None:
            try:
                client.delete(key)
            except Exception:
                self._disable_redis()
        with self._lock:
            self._memory.pop(key, None)

    # -- internals --------------------------------------------------------

    def _client(self):
        if not self.settings.rate_limit_enabled:
            return None
        if self._redis is not None:
            if self._redis_injected:
                return self._redis
            if time.monotonic() < self._redis_disabled_until:
                return None
            return self._redis
        if time.monotonic() < self._redis_disabled_until:
            return None
        try:
            self._redis = redis_lib.Redis.from_url(
                self.settings.redis_url,
                socket_connect_timeout=0.25,
                socket_timeout=0.25,
            )
        except Exception:
            self._disable_redis()
            return None
        return self._redis

    def _disable_redis(self) -> None:
        if not self._redis_injected:
            self._redis = None
        self._redis_disabled_until = time.monotonic() + _REDIS_RETRY_COOLDOWN_SECONDS
        logger.warning("Rate limiter: Redis unavailable, using in-memory counters")

    def _increment(self, key: str, window_seconds: int) -> tuple[int, int]:
        client = self._client()
        if client is not None:
            try:
                count = int(client.incr(key))
                ttl = client.ttl(key)
                if ttl is None or ttl < 0:
                    client.expire(key, window_seconds)
                    ttl = window_seconds
                return count, int(ttl)
            except Exception:
                self._disable_redis()
        return self._memory_increment(key, window_seconds)

    def _memory_increment(self, key: str, window_seconds: int) -> tuple[int, int]:
        now = time.monotonic()
        with self._lock:
            count, expires_at = self._memory.get(key, (0, 0.0))
            if expires_at <= now:
                count, expires_at = 0, now + window_seconds
            count += 1
            self._memory[key] = (count, expires_at)
            return count, max(1, int(expires_at - now))

    def _memory_count(self, key: str) -> int:
        with self._lock:
            entry = self._memory.get(key)
            if entry is None or entry[1] <= time.monotonic():
                return 0
            return entry[0]


def client_ip(request: Request) -> str:
    return request.client.host if request.client is not None else "unknown"


def _hash_identity(value: str) -> str:
    return hashlib.sha256(value.strip().casefold().encode()).hexdigest()[:32]


def enforce_rate_limit(
    request: Request,
    *,
    bucket: str,
    identity: str,
    limit: int,
    window_seconds: int,
) -> None:
    settings: Settings = request.app.state.settings
    if not settings.rate_limit_enabled:
        return
    limiter: RateLimiter = request.app.state.rate_limiter
    decision = limiter.hit(
        f"ratelimit:{bucket}:{identity}", limit=limit, window_seconds=window_seconds
    )
    if not decision.allowed:
        raise rate_limited_error(decision.retry_after_seconds)


def rate_limited_error(retry_after_seconds: int) -> APIError:
    return APIError(
        429,
        "rate_limited",
        "Too many requests, please try again later",
        headers={"Retry-After": str(max(1, retry_after_seconds))},
    )


def login_identity(request: Request, email: str) -> str:
    return f"{client_ip(request)}:{_hash_identity(email)}"


# -- AI / STT per-user quota middleware ------------------------------------

_AI_PATHS = (
    re.compile(r"^/api/v1/mamai/(messages|messages/stream|bilateral-translate)$"),
    re.compile(r"^/api/v1/messages/[^/]+/response-guidance(/check)?$"),
    re.compile(r"^/api/v1/private-vent$"),
    re.compile(r"^/api/v1/monitoring/conflict-analyses$"),
)
_MISS_PATHS = (re.compile(r"^/api/v1/doll-light/miss$"),)
_STT_PATHS = (
    re.compile(r"^/api/v1/speech-to-text/[^/]+/transcribe$"),
    re.compile(r"^/api/v1/private-vent/audio/[^/]+/transcribe$"),
)


class QuotaMiddleware:
    """Per-user AI/STT quota for POST endpoints that spend model/STT budget.

    Identity comes from the verified access token; unauthenticated requests
    are left to the auth dependency (cheap 401, no budget spent).
    """

    def __init__(self, app: ASGIApp, *, settings: Settings, limiter: RateLimiter) -> None:
        self.app = app
        self.settings = settings
        self.limiter = limiter

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http" or scope.get("method") != "POST":
            await self.app(scope, receive, send)
            return
        if not self.settings.rate_limit_enabled:
            await self.app(scope, receive, send)
            return
        path = scope.get("path", "")
        if any(pattern.match(path) for pattern in _MISS_PATHS):
            bucket, limit = "miss", self.settings.rate_limit_miss_max
        elif any(pattern.match(path) for pattern in _STT_PATHS):
            bucket, limit = "stt", self.settings.rate_limit_stt_max
        elif any(pattern.match(path) for pattern in _AI_PATHS):
            bucket, limit = "ai", self.settings.rate_limit_ai_max
        else:
            await self.app(scope, receive, send)
            return
        user_id = self._verified_user_id(scope)
        if user_id is None:
            await self.app(scope, receive, send)
            return
        decision = self.limiter.hit(
            f"ratelimit:{bucket}:user:{user_id}",
            limit=limit,
            window_seconds=self.settings.rate_limit_quota_window_seconds,
        )
        if decision.allowed:
            await self.app(scope, receive, send)
            return
        response = JSONResponse(
            status_code=429,
            content={
                "error": {
                    "code": "rate_limited",
                    "message": "Too many requests, please try again later",
                }
            },
            headers={"Retry-After": str(max(1, decision.retry_after_seconds))},
        )
        await response(scope, receive, send)

    def _verified_user_id(self, scope: Scope) -> str | None:
        headers = dict(scope.get("headers") or [])
        authorization = headers.get(b"authorization", b"").decode("latin-1")
        if not authorization.lower().startswith("bearer "):
            return None
        try:
            claims = decode_token(self.settings, authorization[7:].strip(), "access")
        except TokenError:
            return None
        return str(claims["sub"])
