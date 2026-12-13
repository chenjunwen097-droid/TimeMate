from __future__ import annotations

import asyncio
import logging
from collections import deque
from dataclasses import dataclass
from threading import Lock
from typing import Any

logger = logging.getLogger(__name__)
REPLAY_BUFFER_SIZE = 128


@dataclass(frozen=True)
class Subscription:
    loop: asyncio.AbstractEventLoop
    queue: asyncio.Queue[dict[str, Any]]
    user_id: str | None = None


class CoupleEventBroker:
    def __init__(self, *, queue_size: int = 64) -> None:
        self._queue_size = queue_size
        self._lock = Lock()
        self._next_token = 0
        self._subscriptions: dict[str, dict[int, Subscription]] = {}
        self._seq: dict[str, int] = {}
        self._replay: dict[str, deque[dict[str, Any]]] = {}

    def subscribe(
        self,
        couple_id: str,
        loop: asyncio.AbstractEventLoop,
        *,
        since_seq: int | None = None,
        user_id: str | None = None,
    ) -> tuple[int, asyncio.Queue[dict[str, Any]]]:
        queue: asyncio.Queue[dict[str, Any]] = asyncio.Queue(maxsize=self._queue_size)
        with self._lock:
            self._next_token += 1
            token = self._next_token
            self._subscriptions.setdefault(couple_id, {})[token] = Subscription(
                loop=loop,
                queue=queue,
                user_id=user_id,
            )
            replay = (
                [e for e in self._replay.get(couple_id, ()) if e.get("seq", 0) > since_seq]
                if since_seq is not None
                else []
            )
        for event in replay:
            self._deliver(queue, event)
        return token, queue

    def unsubscribe(self, couple_id: str, token: int) -> None:
        with self._lock:
            subscriptions = self._subscriptions.get(couple_id)
            if subscriptions is None:
                return
            subscriptions.pop(token, None)
            if not subscriptions:
                self._subscriptions.pop(couple_id, None)

    def has_user(self, couple_id: str, user_id: str) -> bool:
        """True when the user holds a live /live connection for this couple.

        Push uses this to avoid duplicating an event the recipient is
        already seeing in app.
        """
        with self._lock:
            return any(
                sub.user_id == user_id for sub in self._subscriptions.get(couple_id, {}).values()
            )

    def publish(self, couple_id: str, event: dict[str, Any]) -> None:
        with self._lock:
            seq = self._seq.get(couple_id, 0) + 1
            self._seq[couple_id] = seq
            event = {**event, "seq": seq}
            buffer = self._replay.setdefault(couple_id, deque(maxlen=REPLAY_BUFFER_SIZE))
            buffer.append(event)
            subscriptions = tuple(self._subscriptions.get(couple_id, {}).values())

        for subscription in subscriptions:
            try:
                subscription.loop.call_soon_threadsafe(
                    self._deliver,
                    subscription.queue,
                    event,
                )
            except RuntimeError:
                continue

    @staticmethod
    def _deliver(queue: asyncio.Queue[dict[str, Any]], event: dict[str, Any]) -> None:
        if queue.full():
            logger.warning(
                "realtime queue full: dropping oldest event seq=%s type=%s",
                event.get("seq"),
                event.get("type"),
            )
            queue.get_nowait()
        queue.put_nowait(event)


class RoomPresenceTracker:
    """Tracks active /room WebSocket connections per couple for non-surveillance co-presence."""

    def __init__(self) -> None:
        self._lock = Lock()
        self._active: dict[str, dict[str, int]] = {}

    def enter(self, couple_id: str, user_id: str) -> bool:
        with self._lock:
            members = self._active.setdefault(couple_id, {})
            members[user_id] = members.get(user_id, 0) + 1
            return len(members) >= 2

    def leave(self, couple_id: str, user_id: str) -> bool:
        with self._lock:
            members = self._active.get(couple_id)
            if not members:
                return False
            count = members.get(user_id, 0) - 1
            if count <= 0:
                members.pop(user_id, None)
            else:
                members[user_id] = count
            if not members:
                self._active.pop(couple_id, None)
                return False
            return len(members) >= 2

    def clear_user(self, couple_id: str, user_id: str) -> bool:
        with self._lock:
            members = self._active.get(couple_id)
            if not members:
                return False
            members.pop(user_id, None)
            if not members:
                self._active.pop(couple_id, None)
                return False
            return len(members) >= 2

    def both_present(self, couple_id: str) -> bool:
        with self._lock:
            return len(self._active.get(couple_id, {})) >= 2

    def is_partner_present(self, couple_id: str, user_id: str) -> bool:
        with self._lock:
            members = self._active.get(couple_id, {})
            return any(member_id != user_id for member_id in members)
