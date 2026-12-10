from collections.abc import Callable
from datetime import UTC, datetime, timedelta

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.doll_light.schemas import (
    MyDollLightResponse,
    PartnerDollLightResponse,
    UpdateDollBindingRequest,
)
from app.errors import APIError
from app.models import CoupleMember, DollBinding, DollLightState

# Freshness windows from the hardware manual (spec doll-light-v5):
# activity states heartbeat every 60s and go lost after 600s of silence;
# presleep adds a 90s jitter-suppression delay; sleep is capped at 14h.
ACTIVITY_FRESHNESS = timedelta(seconds=600)
PRESLEEP_FRESHNESS = timedelta(seconds=690)
SLEEP_FRESHNESS = timedelta(hours=14)
DEFAULT_BRIGHTNESS_PERCENT = 68


class DollLightService:
    def __init__(self, session: Session, clock: Callable[[], datetime]) -> None:
        self.session = session
        self.clock = clock

    def get_me(self, *, user_id: str) -> MyDollLightResponse:
        self._require_membership(user_id)
        return self._my_response(user_id)

    def update_state(self, *, user_id: str, state: str) -> MyDollLightResponse:
        self._require_membership(user_id)
        now = self._now()
        row = self._state_row(user_id, now)
        row.state = state
        row.updated_at = now
        row.heartbeat_at = now
        self.session.commit()
        return self._my_response(user_id)

    def heartbeat(self, *, user_id: str) -> MyDollLightResponse:
        self._require_membership(user_id)
        now = self._now()
        row = self._state_row(user_id, now)
        row.heartbeat_at = now
        self.session.commit()
        return self._my_response(user_id)

    def update_dnd(self, *, user_id: str, dnd_enabled: bool) -> MyDollLightResponse:
        self._require_membership(user_id)
        now = self._now()
        row = self._state_row(user_id, now)
        row.dnd_enabled = dnd_enabled
        row.updated_at = now
        self.session.commit()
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
        row.updated_at = now
        self.session.commit()
        return self._my_response(user_id)

    def update_binding(
        self,
        *,
        user_id: str,
        payload: UpdateDollBindingRequest,
    ) -> MyDollLightResponse:
        self._require_membership(user_id)
        now = self._now()
        binding = self.session.get(DollBinding, user_id)
        if binding is None:
            binding = DollBinding(user_id=user_id, bound=False)
            self.session.add(binding)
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
        return PartnerDollLightResponse(
            effective_state=self._effective_state(bound=bound, row=row, now=self._now()),
            state=None if row is None else row.state,
            bound=bound,
            dnd_enabled=False if row is None else row.dnd_enabled,
            updated_at=None if row is None else self._as_utc(row.updated_at),
            heartbeat_at=(
                None if row is None or row.heartbeat_at is None else self._as_utc(row.heartbeat_at)
            ),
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

    def _state_row(self, user_id: str, now: datetime) -> DollLightState:
        row = self.session.get(DollLightState, user_id)
        if row is None:
            row = DollLightState(
                user_id=user_id,
                state=None,
                dnd_enabled=False,
                brightness_percent=DEFAULT_BRIGHTNESS_PERCENT,
                updated_at=now,
                heartbeat_at=None,
            )
            self.session.add(row)
        return row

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
    def _as_utc(value: datetime) -> datetime:
        if value.tzinfo is None:
            return value.replace(tzinfo=UTC)
        return value.astimezone(UTC)
