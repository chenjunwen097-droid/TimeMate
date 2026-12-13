"""JPush REST sender (https://api.jpush.cn/v3/push).

Auth is HTTP Basic with AppKey as username and Master Secret as password.
Both come from TIMEMATE_JPUSH_* environment variables only; the secret is
never logged, never put in the payload, and never returned to clients.
Without configuration the sender degrades to a no-op so local/dev and
unconfigured deployments keep working.
"""

from __future__ import annotations

import base64
import json
import logging
import time
import urllib.error
import urllib.request
from collections.abc import Callable
from dataclasses import dataclass, field
from typing import Any, Protocol

from app.settings import Settings

logger = logging.getLogger(__name__)

# transport(url, body_bytes, headers) -> HTTP status code
Transport = Callable[[str, bytes, dict[str, str]], int]

MAX_REGISTRATION_IDS = 1000
PUSH_TTL_SECONDS = 86400


@dataclass(frozen=True)
class PushMessage:
    registration_ids: list[str]
    title: str
    body: str
    extras: dict[str, str] = field(default_factory=dict)


class PushSender(Protocol):
    def send(self, message: PushMessage) -> bool: ...


def build_jpush_payload(message: PushMessage) -> dict[str, Any]:
    return {
        "platform": ["android"],
        "audience": {
            "registration_id": message.registration_ids[:MAX_REGISTRATION_IDS],
        },
        "notification": {
            "android": {
                "alert": message.body,
                "title": message.title,
                "extras": dict(message.extras),
            },
        },
        "options": {
            "time_to_live": PUSH_TTL_SECONDS,
            "apns_production": True,
        },
    }


def _urllib_transport(timeout_seconds: float) -> Transport:
    def transport(url: str, body: bytes, headers: dict[str, str]) -> int:
        request = urllib.request.Request(url, data=body, headers=headers, method="POST")
        try:
            with urllib.request.urlopen(request, timeout=timeout_seconds) as response:
                return int(response.status)
        except urllib.error.HTTPError as error:
            return int(error.code)

    return transport


class JPushSender:
    def __init__(
        self,
        settings: Settings,
        *,
        transport: Transport | None = None,
        sleep: Callable[[float], None] = time.sleep,
    ) -> None:
        self._app_key = (settings.jpush_app_key or "").strip()
        self._master_secret = (settings.jpush_master_secret or "").strip()
        self._base_url = (settings.jpush_api_base_url or "https://api.jpush.cn").rstrip("/")
        self._max_retries = max(0, settings.jpush_max_retries)
        self._transport = transport or _urllib_transport(settings.jpush_timeout_seconds)
        self._sleep = sleep

    @property
    def configured(self) -> bool:
        return bool(self._app_key and self._master_secret)

    def send(self, message: PushMessage) -> bool:
        if not message.registration_ids:
            return False
        if not self.configured:
            logger.info(
                "push skipped (jpush not configured): kind=%s devices=%d",
                message.extras.get("kind", "unknown"),
                len(message.registration_ids),
            )
            return False

        body = json.dumps(build_jpush_payload(message), ensure_ascii=False).encode("utf-8")
        credentials = base64.b64encode(f"{self._app_key}:{self._master_secret}".encode()).decode()
        headers = {
            "Authorization": f"Basic {credentials}",
            "Content-Type": "application/json",
        }
        url = f"{self._base_url}/v3/push"
        kind = message.extras.get("kind", "unknown")

        for attempt in range(self._max_retries + 1):
            try:
                status = self._transport(url, body, headers)
            except Exception:
                logger.warning(
                    "push transport error: kind=%s attempt=%d", kind, attempt, exc_info=True
                )
                status = 0
            if 200 <= status < 300:
                logger.info(
                    "push sent: kind=%s devices=%d attempt=%d",
                    kind,
                    len(message.registration_ids),
                    attempt,
                )
                return True
            # 4xx is a request/config problem: retrying cannot help.
            if 400 <= status < 500:
                logger.warning("push rejected: kind=%s status=%d", kind, status)
                return False
            if attempt < self._max_retries:
                self._sleep(0.5 * (2**attempt))
        logger.warning("push failed after retries: kind=%s", kind)
        return False
