from collections.abc import Callable
from datetime import UTC, datetime, timedelta

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.errors import APIError
from app.models import CoupleMember, PartnerCommunicationStatus
from app.partner_status.schemas import SetPartnerStatusRequest

DEFAULT_STATUS_LIFETIME = timedelta(hours=8)
MAX_STATUS_LIFETIME = timedelta(hours=24)


class PartnerStatusService:
    def __init__(
        self,
        session: Session,
        clock: Callable[[], datetime],
    ) -> None:
        self.session = session
        self.clock = clock

    def get_pair(
        self, *, user_id: str
    ) -> tuple[
        PartnerCommunicationStatus | None,
        PartnerCommunicationStatus | None,
    ]:
        membership = self._require_membership(user_id)
        now = self._now()
        mine = self._active_status(user_id, now)
        partner_membership = self.session.scalar(
            select(CoupleMember).where(
                CoupleMember.couple_id == membership.couple_id,
                CoupleMember.user_id != user_id,
            )
        )
        partner = (
            None
            if partner_membership is None
            else self._active_status(partner_membership.user_id, now)
        )
        return mine, partner

    def set_status(
        self,
        *,
        user_id: str,
        payload: SetPartnerStatusRequest,
    ) -> PartnerCommunicationStatus:
        membership = self._require_membership(user_id)
        now = self._now()
        existing = self.session.get(PartnerCommunicationStatus, user_id)
        if existing is not None and self._as_utc(existing.expires_at) <= now:
            self.session.delete(existing)
            self.session.flush()
            existing = None

        created_at = now if existing is None else self._as_utc(existing.created_at)
        latest_allowed = created_at + MAX_STATUS_LIFETIME
        requested = None if payload.expires_at is None else self._as_aware_utc(payload.expires_at)
        if payload.kind == "reply_by":
            if requested is None:
                raise APIError(
                    422,
                    "reply_by_time_required",
                    "A future reply time is required",
                )
            expires_at = requested
        elif requested is None:
            expires_at = min(now + DEFAULT_STATUS_LIFETIME, latest_allowed)
        else:
            expires_at = requested

        if expires_at <= now:
            raise APIError(
                422,
                "status_expiry_must_be_future",
                "Status expiry must be in the future",
            )
        if expires_at > latest_allowed or (
            payload.kind == "reply_by" and expires_at > now + MAX_STATUS_LIFETIME
        ):
            raise APIError(
                422,
                "status_expiry_out_of_range",
                "Status expiry exceeds the allowed maximum",
            )

        if existing is None:
            status = PartnerCommunicationStatus(
                user_id=user_id,
                couple_id=membership.couple_id,
                kind=payload.kind,
                created_at=now,
                updated_at=now,
                expires_at=expires_at,
            )
            self.session.add(status)
        else:
            status = existing
            status.kind = payload.kind
            status.updated_at = now
            status.expires_at = expires_at
        self.session.commit()
        return status

    def clear(self, *, user_id: str) -> None:
        self._require_membership(user_id)
        status = self.session.get(PartnerCommunicationStatus, user_id)
        if status is not None:
            self.session.delete(status)
            self.session.commit()

    def _active_status(
        self,
        user_id: str,
        now: datetime,
    ) -> PartnerCommunicationStatus | None:
        status = self.session.get(PartnerCommunicationStatus, user_id)
        if status is None or self._as_utc(status.expires_at) <= now:
            return None
        return status

    def _require_membership(self, user_id: str) -> CoupleMember:
        membership = self.session.get(CoupleMember, user_id)
        if membership is None:
            raise APIError(403, "not_couple_member", "Couple membership is required")
        return membership

    def _now(self) -> datetime:
        return self._as_aware_utc(self.clock())

    @staticmethod
    def _as_aware_utc(value: datetime) -> datetime:
        if value.tzinfo is None:
            raise APIError(
                422,
                "timezone_required",
                "Status times must include a timezone",
            )
        return value.astimezone(UTC)

    @staticmethod
    def _as_utc(value: datetime) -> datetime:
        if value.tzinfo is None:
            return value.replace(tzinfo=UTC)
        return value.astimezone(UTC)
