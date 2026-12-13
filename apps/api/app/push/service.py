"""Partner push notifications.

Policy (Williams, 2026-12-13):
- Triggers: chat message, capsule sent, 想念 (miss), status card, doll
  state change. Private Vent NEVER pushes (self-only, no import there).
- Copy never carries private bodies: no chat text, no capsule content
  (sealed or not), no status-card note. Only "TA did X" plus a route.
- Recipient in 守夜 (doll-light dnd) gets no push at all; the miss is
  already stored by doll-light and surfaces when dnd ends.
- Recipient with a live /live WebSocket is already seeing the event in
  app, so the push is skipped to avoid duplicates.
"""

from __future__ import annotations

import logging
from collections.abc import Callable
from datetime import UTC, datetime

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import CoupleMember, DollLightState, PushDevice, User
from app.push.sender import PushMessage, PushSender

logger = logging.getLogger(__name__)

# is_online(couple_id, user_id) -> recipient has a live realtime connection
IsOnline = Callable[[str, str], bool]

_STATE_LABELS = {
    "home": "在家",
    "out": "出门了",
    "presleep": "准备睡了",
    "sleep": "睡了",
}

_ROUTES = {
    "chat": "/conversation",
    "capsule": "/emotion/capsule",
    "miss": "/doll/light",
    "status": "/",
    "doll_state": "/doll/light",
}


def build_notification(
    kind: str,
    *,
    sender_name: str = "TA",
    state: str | None = None,
) -> tuple[str, str, dict[str, str]]:
    name = (sender_name or "TA").strip() or "TA"
    if kind == "chat":
        body = f"{name} 给你发来一条消息"
    elif kind == "capsule":
        body = f"{name} 寄来一枚情感胶囊"
    elif kind == "miss":
        body = f"{name} 在想你"
    elif kind == "status":
        body = f"{name} 更新了状态"
    elif kind == "doll_state":
        label = _STATE_LABELS.get(state or "", "更新了状态")
        body = f"{name} {label}" if state in _STATE_LABELS else f"{name} 更新了状态"
    else:
        body = f"{name} 有新动态"
    extras = {"kind": kind, "route": _ROUTES.get(kind, "/")}
    return "TimeMate", body, extras


class PushService:
    def __init__(
        self,
        session: Session,
        sender: PushSender,
        *,
        is_online: IsOnline | None = None,
    ) -> None:
        self.session = session
        self.sender = sender
        self.is_online = is_online

    # --- device registry ---------------------------------------------------

    def register_device(
        self,
        *,
        user_id: str,
        registration_id: str,
        platform: str = "android",
    ) -> PushDevice:
        now = datetime.now(UTC)
        device = self.session.scalar(
            select(PushDevice).where(PushDevice.registration_id == registration_id)
        )
        if device is None:
            device = PushDevice(
                user_id=user_id,
                registration_id=registration_id,
                platform=platform,
                enabled=True,
                created_at=now,
                updated_at=now,
                last_seen_at=now,
            )
            self.session.add(device)
        else:
            # Account switch on the same phone: move ownership.
            device.user_id = user_id
            device.platform = platform
            device.enabled = True
            device.updated_at = now
            device.last_seen_at = now
        self.session.commit()
        self.session.refresh(device)
        return device

    def unregister_device(self, *, user_id: str, registration_id: str) -> None:
        device = self.session.scalar(
            select(PushDevice).where(
                PushDevice.registration_id == registration_id,
                PushDevice.user_id == user_id,
            )
        )
        if device is not None:
            self.session.delete(device)
            self.session.commit()

    # --- sending -----------------------------------------------------------

    def notify_partner(
        self,
        *,
        sender_user_id: str,
        kind: str,
        state: str | None = None,
    ) -> bool:
        """Push the sender's partner. Returns True only if a push was sent."""
        try:
            return self._notify_partner(sender_user_id=sender_user_id, kind=kind, state=state)
        except Exception:
            # Push is best-effort: it must never fail the triggering request.
            logger.exception("push notify failed: kind=%s", kind)
            return False

    def _notify_partner(
        self,
        *,
        sender_user_id: str,
        kind: str,
        state: str | None,
    ) -> bool:
        membership = self.session.get(CoupleMember, sender_user_id)
        if membership is None:
            return False
        partner = self.session.scalar(
            select(CoupleMember).where(
                CoupleMember.couple_id == membership.couple_id,
                CoupleMember.user_id != sender_user_id,
            )
        )
        if partner is None:
            return False
        recipient_id = partner.user_id

        recipient_row = self.session.get(DollLightState, recipient_id)
        if recipient_row is not None and recipient_row.dnd_enabled:
            logger.info("push skipped (recipient dnd): kind=%s", kind)
            return False

        if self.is_online is not None and self.is_online(membership.couple_id, recipient_id):
            logger.info("push skipped (recipient online): kind=%s", kind)
            return False

        registration_ids = list(
            self.session.scalars(
                select(PushDevice.registration_id).where(
                    PushDevice.user_id == recipient_id,
                    PushDevice.enabled.is_(True),
                )
            )
        )
        if not registration_ids:
            return False

        sender_user = self.session.get(User, sender_user_id)
        sender_name = sender_user.nickname if sender_user is not None else "TA"
        title, body, extras = build_notification(kind, sender_name=sender_name, state=state)
        return self.sender.send(
            PushMessage(
                registration_ids=registration_ids,
                title=title,
                body=body,
                extras=extras,
            )
        )


def notify_partner_in_background(
    session_factory,
    sender: PushSender,
    *,
    sender_user_id: str,
    kind: str,
    state: str | None = None,
    is_online: IsOnline | None = None,
) -> None:
    """Background-task entry point with its own session."""
    with session_factory() as session:
        PushService(session, sender, is_online=is_online).notify_partner(
            sender_user_id=sender_user_id,
            kind=kind,
            state=state,
        )
