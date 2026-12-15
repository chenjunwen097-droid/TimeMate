from collections.abc import Callable
from datetime import UTC, datetime, timedelta
from typing import Any

from sqlalchemy import func, select, update
from sqlalchemy.dialects import postgresql, sqlite
from sqlalchemy.orm import Session

from app.doll_light.mqtt_bridge import DollMqttBridge, resolve_slot
from app.doll_light.schemas import (
    DollMissEventResponse,
    DollMissPendingResponse,
    MyDollLightResponse,
    PartnerDollLightResponse,
    UpdateDollBindingRequest,
)
from app.errors import APIError
from app.models import CoupleMember, DollBinding, DollLightState, DollMissEvent

# Freshness windows from the hardware manual (spec doll-light-v5):
# activity states heartbeat every 60s and go lost after 600s of silence;
# presleep adds a 90s jitter-suppression delay; sleep is capped at 14h.
ACTIVITY_FRESHNESS = timedelta(seconds=600)
PRESLEEP_FRESHNESS = timedelta(seconds=690)
SLEEP_FRESHNESS = timedelta(hours=14)
# An unacknowledged miss (live or stored) expires after 24h.
MISS_EXPIRY = timedelta(hours=24)
DEFAULT_BRIGHTNESS_PERCENT = 68
MISS_RATE_LIMIT = 5
MISS_RATE_WINDOW = timedelta(seconds=60)
MISS_PENDING_LIMIT = 50
MISS_UNACKED_LIMIT = 20

# Publishes a realtime event to a couple's existing /live channel:
# publish(couple_id, {"type": "doll_light", "data": {...}}).
PublishEvent = Callable[[str, dict[str, Any]], None]


class DollLightService:
    def __init__(
        self,
        session: Session,
        clock: Callable[[], datetime],
        publish: PublishEvent | None = None,
        mqtt_bridge: DollMqttBridge | None = None,
    ) -> None:
        self.session = session
        self.clock = clock
        self.publish = publish
        # Optional hardware bridge. None keeps the pure REST/WS behaviour used
        # by existing tests and any deployment without dolls attached.
        self.mqtt_bridge = mqtt_bridge
        self.last_state_changed = False

    def _bridge(self) -> DollMqttBridge | None:
        return self.mqtt_bridge

    @staticmethod
    def _rev(now: datetime) -> int:
        """Monotonic uint32 revision for the firmware's QoS1 de-dup check.

        The ESP32 parses ``rev`` into uint32_t, so an epoch-ms value would
        overflow. A seconds-since-2020 counter stays well inside uint32 for
        centuries and still increases on every heartbeat.
        """
        epoch = datetime(2020, 1, 1, tzinfo=UTC)
        return int((now - epoch).total_seconds())

    def get_me(self, *, user_id: str) -> MyDollLightResponse:
        self._require_membership(user_id)
        return self._my_response(user_id)

    def update_state(self, *, user_id: str, state: str) -> MyDollLightResponse:
        membership = self._require_membership(user_id)
        now = self._now()
        row = self._state_row(user_id, now)
        self.last_state_changed = row.state != state
        row.state = state
        row.updated_at = now
        row.heartbeat_at = now
        self.session.commit()
        self._publish_state(membership.couple_id, user_id, kind="state")
        binding = self.session.get(DollBinding, user_id)
        if self.mqtt_bridge is not None:
            self.mqtt_bridge.publish_state(
                slot=resolve_slot(None if binding is None else binding.device_label),
                state=state,
                rev=self._rev(now),
            )
        return self._my_response(user_id)

    def heartbeat(self, *, user_id: str) -> MyDollLightResponse:
        membership = self._require_membership(user_id)
        now = self._now()
        row = self._state_row(user_id, now)
        row.heartbeat_at = now
        self.session.commit()
        self._publish_state(membership.couple_id, user_id, kind="heartbeat")
        # A heartbeat must also refresh the doll's presence timestamp. The
        # firmware treats "no state for 10 min" as lost, so a REST-only
        # heartbeat would make both dolls drift grey while the phone is fine.
        binding = self.session.get(DollBinding, user_id)
        if self.mqtt_bridge is not None and row.state is not None:
            self.mqtt_bridge.publish_state(
                slot=resolve_slot(None if binding is None else binding.device_label),
                state=row.state,
                rev=self._rev(now),
            )
        return self._my_response(user_id)

    def update_dnd(self, *, user_id: str, dnd_enabled: bool) -> MyDollLightResponse:
        membership = self._require_membership(user_id)
        now = self._now()
        row = self._state_row(user_id, now)
        row.dnd_enabled = dnd_enabled
        # Deliberately do not touch updated_at/heartbeat_at: toggling dnd
        # must not revive a lost (stale) state or extend sleep freshness.
        if not dnd_enabled:
            self.session.execute(
                update(DollMissEvent)
                .where(
                    DollMissEvent.couple_id == membership.couple_id,
                    DollMissEvent.sender_user_id != user_id,
                    DollMissEvent.status == "stored",
                    DollMissEvent.acknowledged_at.is_(None),
                )
                .values(status="live")
            )
        self.session.commit()
        self._publish_state(membership.couple_id, user_id, kind="dnd")
        binding = self.session.get(DollBinding, user_id)
        if self.mqtt_bridge is not None:
            self.mqtt_bridge.publish_dnd(
                slot=resolve_slot(None if binding is None else binding.device_label),
                enabled=dnd_enabled,
            )
        return self._my_response(user_id)

    def update_brightness(
        self,
        *,
        user_id: str,
        brightness_percent: int,
    ) -> MyDollLightResponse:
        self._require_membership(user_id)
        now = self._now()
        row = self._state_row(user_id, now)
        row.brightness_percent = brightness_percent
        # No updated_at refresh: brightness must not extend freshness.
        self.session.commit()
        binding = self.session.get(DollBinding, user_id)
        if self.mqtt_bridge is not None:
            self.mqtt_bridge.publish_brightness(
                slot=resolve_slot(None if binding is None else binding.device_label),
                brightness_percent=brightness_percent,
            )
        return self._my_response(user_id)

    def update_binding(
        self,
        *,
        user_id: str,
        payload: UpdateDollBindingRequest,
    ) -> MyDollLightResponse:
        membership = self._require_membership(user_id)
        now = self._now()
        binding = self._binding_row(user_id)
        if payload.bound:
            if not binding.bound or binding.bound_at is None:
                binding.bound_at = now
            binding.bound = True
            if payload.device_label is not None:
                binding.device_label = payload.device_label
        else:
            binding.bound = False
            binding.bound_at = None
            binding.device_label = None
        self.session.commit()
        self._publish_state(membership.couple_id, user_id, kind="binding")
        return self._my_response(user_id)

    def get_partner(self, *, user_id: str) -> PartnerDollLightResponse:
        membership = self._require_membership(user_id)
        partner_membership = self.session.scalar(
            select(CoupleMember).where(
                CoupleMember.couple_id == membership.couple_id,
                CoupleMember.user_id != user_id,
            )
        )
        if partner_membership is None:
            return PartnerDollLightResponse(
                effective_state="lost",
                state=None,
                bound=False,
                dnd_enabled=False,
                updated_at=None,
                heartbeat_at=None,
            )

        partner_id = partner_membership.user_id
        binding = self.session.get(DollBinding, partner_id)
        bound = binding is not None and binding.bound
        row = self.session.get(DollLightState, partner_id)
        effective = self._effective_state(bound=bound, row=row, now=self._now())
        lost = effective == "lost"
        return PartnerDollLightResponse(
            effective_state=effective,
            # Lost hides raw state/timestamps: partner only learns "lost".
            state=None if row is None or lost else row.state,
            bound=bound,
            dnd_enabled=False if row is None else row.dnd_enabled,
            updated_at=None if row is None or lost else self._as_utc(row.updated_at),
            heartbeat_at=(
                None
                if row is None or row.heartbeat_at is None or lost
                else self._as_utc(row.heartbeat_at)
            ),
        )

    def send_miss(self, *, user_id: str) -> DollMissEventResponse:
        membership = self._require_membership(user_id)
        partner = self._partner_membership(membership, user_id)
        if partner is None:
            # Single-member couple: nobody can receive the miss, so an
            # explicit conflict beats a fake "live" receipt.
            raise APIError(409, "partner_missing", "Partner is missing")
        now = self._now()
        recent_count = self.session.scalar(
            select(func.count())
            .select_from(DollMissEvent)
            .where(
                DollMissEvent.sender_user_id == user_id,
                DollMissEvent.created_at >= now - MISS_RATE_WINDOW,
            )
        )
        unacked_count = self.session.scalar(
            select(func.count())
            .select_from(DollMissEvent)
            .where(
                DollMissEvent.sender_user_id == user_id,
                DollMissEvent.acknowledged_at.is_(None),
                DollMissEvent.status != "expired",
            )
        )
        if (recent_count or 0) >= MISS_RATE_LIMIT or (unacked_count or 0) >= MISS_UNACKED_LIMIT:
            raise APIError(429, "miss_rate_limited", "Too many miss events; try again later")
        partner_row = self.session.get(DollLightState, partner.user_id)
        # 守夜寄存: a miss never lights the partner up during dnd, and it
        # never writes the state table or changes effective state.
        status = "stored" if partner_row is not None and partner_row.dnd_enabled else "live"
        event = DollMissEvent(
            sender_user_id=user_id,
            couple_id=membership.couple_id,
            status=status,
            created_at=now,
            acknowledged_at=None,
        )
        self.session.add(event)
        self.session.commit()
        response = self._miss_response(event)
        self._publish(
            membership.couple_id,
            {
                "kind": "miss",
                "id": response.id,
                "status": response.status,
                "sender_user_id": response.sender_user_id,
                "created_at": self._iso(response.created_at),
            },
        )
        # Only a live miss may light the receiver's doll. A stored miss is the
        # backend's promise to surface the fact when dnd ends; the firmware has
        # its own dnd gate, and we must not rely on it being in sync — sending a
        # stored miss here could flash a sleeping doll if that sync ever lagged.
        if status == "live" and self.mqtt_bridge is not None:
            partner_binding = self.session.get(DollBinding, partner.user_id)
            partner_slot = resolve_slot(
                None if partner_binding is None else partner_binding.device_label
            )
            self.mqtt_bridge.publish_miss(slot=partner_slot, miss_id=response.id)
        return response

    def pending_miss(self, *, user_id: str) -> DollMissPendingResponse:
        membership = self._require_membership(user_id)
        now = self._now()
        rows = list(
            self.session.scalars(
                select(DollMissEvent)
                .where(
                    DollMissEvent.couple_id == membership.couple_id,
                    DollMissEvent.sender_user_id != user_id,
                    DollMissEvent.acknowledged_at.is_(None),
                    DollMissEvent.status != "expired",
                )
                .order_by(DollMissEvent.created_at)
                .limit(MISS_PENDING_LIMIT)
            )
        )
        my_row = self.session.get(DollLightState, user_id)
        receiver_in_dnd = my_row is not None and my_row.dnd_enabled
        pending = []
        changed = False
        for row in rows:
            if now - self._as_utc(row.created_at) > MISS_EXPIRY:
                row.status = "expired"
                changed = True
            else:
                if row.status == "stored" and not receiver_in_dnd:
                    row.status = "live"
                    changed = True
                pending.append(row)
        if changed:
            self.session.commit()
        return DollMissPendingResponse(items=[self._miss_response(row) for row in pending])

    def ack_miss(self, *, user_id: str, miss_id: str) -> DollMissEventResponse:
        membership = self._require_membership(user_id)
        event = self.session.get(DollMissEvent, miss_id)
        # Only the receiver may ack: own, other-couple, and unknown ids all
        # read as not found.
        if (
            event is None
            or event.couple_id != membership.couple_id
            or event.sender_user_id == user_id
        ):
            raise APIError(404, "miss_event_not_found", "Miss event was not found")
        if event.acknowledged_at is not None:
            return self._miss_response(event)
        now = self._now()
        if event.status == "expired" or now - self._as_utc(event.created_at) > MISS_EXPIRY:
            if event.status != "expired":
                event.status = "expired"
                self.session.commit()
            raise APIError(404, "miss_event_not_found", "Miss event was not found")
        result = self.session.execute(
            update(DollMissEvent)
            .where(
                DollMissEvent.id == miss_id,
                DollMissEvent.acknowledged_at.is_(None),
            )
            .values(acknowledged_at=now)
        )
        self.session.commit()
        if result.rowcount != 1:
            # Concurrent ack won; idempotent replay without re-broadcast.
            self.session.refresh(event)
            return self._miss_response(event)
        event.acknowledged_at = now
        response = self._miss_response(event)
        self._publish(
            membership.couple_id,
            {
                "kind": "miss_ack",
                "id": response.id,
                "status": response.status,
                "sender_user_id": response.sender_user_id,
                "acknowledged_by": user_id,
                "acknowledged_at": self._iso(now),
            },
        )
        return response

    def _partner_membership(
        self,
        membership: CoupleMember,
        user_id: str,
    ) -> CoupleMember | None:
        return self.session.scalar(
            select(CoupleMember).where(
                CoupleMember.couple_id == membership.couple_id,
                CoupleMember.user_id != user_id,
            )
        )

    def _miss_response(self, event: DollMissEvent) -> DollMissEventResponse:
        return DollMissEventResponse(
            id=event.id,
            sender_user_id=event.sender_user_id,
            status=event.status,
            created_at=self._as_utc(event.created_at),
            acknowledged_at=(
                None if event.acknowledged_at is None else self._as_utc(event.acknowledged_at)
            ),
        )

    def _publish(self, couple_id: str, data: dict[str, Any]) -> None:
        # Reuses the messages /live channel: the broker forwards every
        # queued event, so no second connection or broker change is needed.
        if self.publish is not None:
            self.publish(couple_id, {"type": "doll_light", "data": data})

    def _publish_state(self, couple_id: str, user_id: str, *, kind: str) -> None:
        if self.publish is None:
            return
        row = self.session.get(DollLightState, user_id)
        binding = self.session.get(DollBinding, user_id)
        bound = binding is not None and binding.bound
        effective = self._effective_state(bound=bound, row=row, now=self._now())
        lost = effective == "lost"
        updated_at = None if row is None or lost else self._as_utc(row.updated_at)
        self._publish(
            couple_id,
            {
                "kind": kind,
                "user_id": user_id,
                "state": None if row is None or lost else row.state,
                "effective_state": effective,
                "dnd_enabled": False if row is None else row.dnd_enabled,
                "bound": bound,
                "updated_at": None if updated_at is None else self._iso(updated_at),
            },
        )

    def _effective_state(
        self,
        *,
        bound: bool,
        row: DollLightState | None,
        now: datetime,
    ) -> str:
        # No doll bound on the partner side reads as lost, however fresh the
        # stored state is (Williams, spec doll-light-v5).
        if not bound:
            return "lost"
        if row is None or row.state is None:
            return "idle"
        updated_at = self._as_utc(row.updated_at)
        heartbeat_at = updated_at if row.heartbeat_at is None else self._as_utc(row.heartbeat_at)
        if row.state == "sleep":
            last_seen = max(heartbeat_at, updated_at)
            return "lost" if now - last_seen > SLEEP_FRESHNESS else "sleep"
        window = PRESLEEP_FRESHNESS if row.state == "presleep" else ACTIVITY_FRESHNESS
        return "lost" if now - heartbeat_at > window else row.state

    def _insert_ignore(self, model, values: dict) -> None:
        dialect = self.session.bind.dialect.name if self.session.bind else "sqlite"
        insert = postgresql.insert if dialect == "postgresql" else sqlite.insert
        self.session.execute(
            insert(model).values(**values).on_conflict_do_nothing(index_elements=["user_id"])
        )

    def _state_row(self, user_id: str, now: datetime) -> DollLightState:
        row = self.session.get(DollLightState, user_id)
        if row is None:
            # ON CONFLICT DO NOTHING: concurrent first writes don't PK-crash
            # or clobber the winner's row.
            self._insert_ignore(
                DollLightState,
                {
                    "user_id": user_id,
                    "state": None,
                    "dnd_enabled": False,
                    "brightness_percent": DEFAULT_BRIGHTNESS_PERCENT,
                    "updated_at": now,
                    "heartbeat_at": None,
                },
            )
            self.session.flush()
            row = self.session.get(DollLightState, user_id)
            assert row is not None
        return row

    def _binding_row(self, user_id: str) -> DollBinding:
        binding = self.session.get(DollBinding, user_id)
        if binding is None:
            self._insert_ignore(
                DollBinding,
                {"user_id": user_id, "bound": False, "bound_at": None, "device_label": None},
            )
            self.session.flush()
            binding = self.session.get(DollBinding, user_id)
            assert binding is not None
        return binding

    def _my_response(self, user_id: str) -> MyDollLightResponse:
        row = self.session.get(DollLightState, user_id)
        binding = self.session.get(DollBinding, user_id)
        return MyDollLightResponse(
            state=None if row is None else row.state,
            dnd_enabled=False if row is None else row.dnd_enabled,
            brightness_percent=(
                DEFAULT_BRIGHTNESS_PERCENT if row is None else row.brightness_percent
            ),
            bound=False if binding is None else binding.bound,
            bound_at=(
                None
                if binding is None or binding.bound_at is None
                else self._as_utc(binding.bound_at)
            ),
            device_label=None if binding is None else binding.device_label,
            updated_at=None if row is None else self._as_utc(row.updated_at),
            heartbeat_at=(
                None if row is None or row.heartbeat_at is None else self._as_utc(row.heartbeat_at)
            ),
        )

    def _require_membership(self, user_id: str) -> CoupleMember:
        membership = self.session.get(CoupleMember, user_id)
        if membership is None:
            raise APIError(403, "not_couple_member", "Couple membership is required")
        return membership

    def _now(self) -> datetime:
        return self._as_utc(self.clock())

    @staticmethod
    def _iso(value: datetime) -> str:
        return value.isoformat().replace("+00:00", "Z")

    @staticmethod
    def _as_utc(value: datetime) -> datetime:
        if value.tzinfo is None:
            return value.replace(tzinfo=UTC)
        return value.astimezone(UTC)
