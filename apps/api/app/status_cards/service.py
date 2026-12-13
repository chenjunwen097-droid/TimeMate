from collections.abc import Callable
from datetime import UTC, datetime, timedelta

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.errors import APIError
from app.models import CoupleMember, StatusCard, User
from app.status_cards.schemas import PublishStatusCardRequest, StatusCardResponse
from app.storage.object_keys import is_avatar_key, is_couple_shared_media_key

STATUS_CARD_LIFETIME = timedelta(hours=48)


class StatusCardService:
    def __init__(
        self,
        session: Session,
        clock: Callable[[], datetime],
        media_storage=None,
    ) -> None:
        self.session = session
        self.clock = clock
        self.media_storage = media_storage

    def get_pair(
        self,
        *,
        user_id: str,
    ) -> tuple[StatusCardResponse | None, StatusCardResponse | None, list[StatusCardResponse]]:
        membership = self._require_membership(user_id)
        now = self._now()
        partner_membership = self.session.scalar(
            select(CoupleMember).where(
                CoupleMember.couple_id == membership.couple_id,
                CoupleMember.user_id != user_id,
            )
        )
        mine = self._active_status(
            user_id=user_id,
            couple_id=membership.couple_id,
            now=now,
        )
        partner = (
            None
            if partner_membership is None
            else self._active_status(
                user_id=partner_membership.user_id,
                couple_id=membership.couple_id,
                now=now,
            )
        )
        history = list(
            self.session.scalars(
                select(StatusCard)
                .where(
                    StatusCard.couple_id == membership.couple_id,
                    StatusCard.memory_removed_at.is_(None),
                )
                .order_by(StatusCard.published_at.desc(), StatusCard.id.desc())
                .limit(50)
            )
        )
        owner_profiles = self._owner_profiles(
            {card.owner_id for card in history}
            | ({user_id} if mine is not None else set())
            | (
                {partner_membership.user_id}
                if partner_membership is not None and partner is not None
                else set()
            )
        )
        return (
            None if mine is None else self._response(mine, owner_profiles),
            None if partner is None else self._response(partner, owner_profiles),
            [self._response(card, owner_profiles) for card in history],
        )

    def publish(
        self,
        *,
        user_id: str,
        payload: PublishStatusCardRequest,
    ) -> StatusCardResponse:
        membership = self._require_membership(user_id)
        if payload.photo_object_key is not None and not is_couple_shared_media_key(
            payload.photo_object_key, membership.couple_id
        ):
            raise APIError(
                422, "invalid_object_key", "Object key is not valid for this couple"
            )
        now = self._now()
        card = StatusCard(
            couple_id=membership.couple_id,
            owner_id=user_id,
            emotion=payload.emotion,
            note=payload.note.strip(),
            has_photo=payload.has_photo,
            photo_object_key=payload.photo_object_key,
            published_at=now,
            expires_at=now + STATUS_CARD_LIFETIME,
        )
        self.session.add(card)
        self.session.commit()
        return self._response(card, self._owner_profiles({user_id}))

    def remove_memory(self, *, user_id: str, card_id: str) -> None:
        membership = self._require_membership(user_id)
        card = self.session.get(StatusCard, card_id)
        if card is None or card.couple_id != membership.couple_id:
            raise APIError(404, "status_card_not_found", "Status Card was not found")
        if card.memory_removed_at is None:
            card.memory_removed_at = self._now()
            self.session.commit()

    def cancel_active(self, *, user_id: str) -> None:
        membership = self._require_membership(user_id)
        now = self._now()
        active_cards = list(
            self.session.scalars(
                select(StatusCard).where(
                    StatusCard.owner_id == user_id,
                    StatusCard.couple_id == membership.couple_id,
                    StatusCard.expires_at > now,
                )
            )
        )
        if not active_cards:
            return
        for card in active_cards:
            card.expires_at = now
        self.session.commit()

    def _active_status(
        self,
        *,
        user_id: str,
        couple_id: str,
        now: datetime,
    ) -> StatusCard | None:
        return self.session.scalar(
            select(StatusCard)
            .where(
                StatusCard.owner_id == user_id,
                StatusCard.couple_id == couple_id,
                StatusCard.expires_at > now,
            )
            .order_by(StatusCard.published_at.desc(), StatusCard.id.desc())
            .limit(1)
        )

    def _response(
        self,
        card: StatusCard,
        owner_profiles: dict[str, tuple[str, str, str | None]],
    ) -> StatusCardResponse:
        profile = owner_profiles.get(card.owner_id, ("伴侣", "lavender", None))
        avatar_object_key = profile[2]
        return StatusCardResponse(
            id=card.id,
            owner_id=card.owner_id,
            owner_name=profile[0],
            owner_avatar_key=profile[1],
            owner_avatar_url=(
                self.media_storage.create_download_url(object_key=avatar_object_key)
                if is_avatar_key(avatar_object_key, card.owner_id)
                and self.media_storage is not None
                else None
            ),
            emotion=card.emotion,
            note=card.note,
            has_photo=card.has_photo,
            photo_url=(
                self.media_storage.create_download_url(object_key=card.photo_object_key)
                if is_couple_shared_media_key(card.photo_object_key, card.couple_id)
                and self.media_storage is not None
                else None
            ),
            published_at=self._as_utc(card.published_at),
            expires_at=self._as_utc(card.expires_at),
        )

    def _owner_profiles(self, user_ids: set[str]) -> dict[str, tuple[str, str, str | None]]:
        if not user_ids:
            return {}
        users = self.session.scalars(select(User).where(User.id.in_(user_ids)))
        return {
            user.id: (
                user.nickname or user.email.partition("@")[0] or user.email,
                user.avatar_key or "lavender",
                user.avatar_object_key,
            )
            for user in users
        }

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
