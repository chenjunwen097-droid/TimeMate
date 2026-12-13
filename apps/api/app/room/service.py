from __future__ import annotations

import logging
import threading
from datetime import UTC, datetime, timedelta
from typing import Any

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.errors import APIError
from app.models import (
    CoupleMember,
    CoupleRoomState,
    Message,
    RoomDarkroomPrint,
    StatusCard,
    User,
)
from app.realtime.broker import CoupleEventBroker, RoomPresenceTracker
from app.room.negative import ensure_negative_object_key
from app.room.schemas import (
    CreateDarkroomPrintRequest,
    DarkroomPrintResponse,
    FilmFrameResponse,
    FilmRollResponse,
    LampTapResponse,
    RoomAtmosphere,
    RoomPreferencesResponse,
    RoomStateResponse,
)
from app.storage.object_keys import is_room_photo_key, require_room_photo_key

MAX_DARKROOM_PRINTS = 18
WALL_SLOT_COUNT = 7
# GET /room/state may lazily generate at most this many negatives per
# request (was up to 72 serial S3+Pillow round trips).
MAX_NEGATIVE_GENERATIONS_PER_GET = 6
logger = logging.getLogger(__name__)
_couple_locks: dict[str, threading.Lock] = {}
_couple_locks_guard = threading.Lock()


def _couple_lock(couple_id: str) -> threading.Lock:
    with _couple_locks_guard:
        return _couple_locks.setdefault(couple_id, threading.Lock())


class RoomService:
    def __init__(
        self,
        session: Session,
        *,
        clock,
        media_storage: Any = None,
        broker: CoupleEventBroker | None = None,
        presence: RoomPresenceTracker | None = None,
    ) -> None:
        self.session = session
        self.clock = clock
        self.media_storage = media_storage
        self.broker = broker
        self.presence = presence

    def get_state(self, user: User) -> RoomStateResponse:
        membership = self.session.get(CoupleMember, user.id)
        if membership is None:
            return RoomStateResponse(
                paired=False,
                couple_id=None,
                atmosphere="auto",
                copresence_enabled=user.room_copresence_enabled,
                partner_in_room=False,
                prints=[],
                film_rolls=[],
            )

        couple_id = membership.couple_id
        state = self._get_or_create_room_state(couple_id)
        prints = list(
            self.session.scalars(
                select(RoomDarkroomPrint)
                .where(RoomDarkroomPrint.couple_id == couple_id)
                .order_by(RoomDarkroomPrint.created_at.desc())
                .limit(MAX_DARKROOM_PRINTS)
            )
        )
        printed_keys = {item.photo_object_key for item in prints}
        film_rolls = self._build_film_rolls(couple_id, printed_keys)

        partner_in_room = self._compute_partner_in_room(couple_id, user)
        lamp_lit_nickname = self._user_nickname(state.lamp_lit_by_user_id)

        return RoomStateResponse(
            paired=True,
            couple_id=couple_id,
            atmosphere=state.atmosphere,  # type: ignore[arg-type]
            copresence_enabled=user.room_copresence_enabled,
            partner_in_room=partner_in_room,
            lamp_lit_by_user_id=state.lamp_lit_by_user_id,
            lamp_lit_by_nickname=lamp_lit_nickname,
            lamp_lit_at=self._as_utc(state.lamp_lit_at) if state.lamp_lit_at else None,
            prints=[self._print_response(item) for item in prints],
            film_rolls=film_rolls,
        )

    def update_atmosphere(
        self,
        user: User,
        atmosphere: RoomAtmosphere,
    ) -> RoomStateResponse:
        membership = self._require_membership(user.id)
        state = self._get_or_create_room_state(membership.couple_id)
        state.atmosphere = atmosphere
        state.updated_at = self._as_utc(self.clock())
        self.session.commit()

        if self.broker is not None:
            self.broker.publish(
                membership.couple_id,
                {
                    "type": "room.atmosphere_updated",
                    "data": {
                        "atmosphere": atmosphere,
                        "updated_by_user_id": user.id,
                    },
                },
            )
        return self.get_state(user)

    def tap_lamp(self, user: User) -> LampTapResponse:
        membership = self._require_membership(user.id)
        now = self._as_utc(self.clock())
        state = self._get_or_create_room_state(membership.couple_id)
        state.lamp_lit_by_user_id = user.id
        state.lamp_lit_at = now
        state.updated_at = now
        self.session.commit()

        partner_in_room = self._compute_partner_in_room(membership.couple_id, user)
        nickname = user.nickname or user.email.partition("@")[0] or "TA"
        response = LampTapResponse(
            lamp_lit_by_user_id=user.id,
            lamp_lit_by_nickname=nickname,
            lamp_lit_at=now,
            partner_in_room=partner_in_room,
        )
        if self.broker is not None:
            self.broker.publish(
                membership.couple_id,
                {
                    "type": "room.lamp_resonance",
                    "data": response.model_dump(mode="json"),
                },
            )
        return response

    def update_preferences(
        self,
        user: User,
        *,
        room_copresence_enabled: bool,
    ) -> RoomPreferencesResponse:
        user.room_copresence_enabled = room_copresence_enabled
        self.session.commit()

        membership = self.session.get(CoupleMember, user.id)
        if membership is not None and not room_copresence_enabled and self.presence is not None:
            self.presence.clear_user(membership.couple_id, user.id)
            if self.broker is not None:
                self.broker.publish(
                    membership.couple_id,
                    {
                        "type": "room.copresence",
                        "data": {"partner_in_room": False},
                    },
                )

        return RoomPreferencesResponse(room_copresence_enabled=user.room_copresence_enabled)

    def create_print(
        self,
        user: User,
        payload: CreateDarkroomPrintRequest,
    ) -> DarkroomPrintResponse:
        membership = self._require_membership(user.id)
        with _couple_lock(membership.couple_id):
            return self._create_print_locked(user, payload, membership.couple_id)

    def _create_print_locked(
        self,
        user: User,
        payload: CreateDarkroomPrintRequest,
        couple_id: str,
    ) -> DarkroomPrintResponse:
        existing = list(
            self.session.scalars(
                select(RoomDarkroomPrint)
                .where(RoomDarkroomPrint.couple_id == couple_id)
                .order_by(RoomDarkroomPrint.created_at.desc())
            )
        )
        if len(existing) >= MAX_DARKROOM_PRINTS:
            raise APIError(
                409,
                "darkroom_wall_full",
                f"照片墙最多同时珍藏 {MAX_DARKROOM_PRINTS} 张冲印照片，请先取下一张再冲印。",
            )

        used_slots = {item.wall_slot_index for item in existing[:WALL_SLOT_COUNT]}
        next_slot = next(
            (idx for idx in range(WALL_SLOT_COUNT) if idx not in used_slots),
            len(existing) % WALL_SLOT_COUNT,
        )

        require_room_photo_key(payload.photo_object_key, couple_id)
        negative_key = ensure_negative_object_key(self.media_storage, payload.photo_object_key)
        now = self._as_utc(self.clock())
        captured_date = (payload.captured_date or now.strftime("%Y-%m-%d")).strip()[:16]

        record = RoomDarkroomPrint(
            couple_id=couple_id,
            created_by_user_id=user.id,
            source_type=payload.source_type,
            source_id=payload.source_id,
            photo_object_key=payload.photo_object_key,
            negative_object_key=negative_key,
            caption=payload.caption.strip(),
            mood_key=payload.mood_key,
            captured_date=captured_date,
            wall_slot_index=next_slot,
            created_at=now,
        )
        self.session.add(record)
        self.session.commit()
        self.session.refresh(record)

        response = self._print_response(record)
        if self.broker is not None:
            self.broker.publish(
                couple_id,
                {
                    "type": "room.print_added",
                    "data": response.model_dump(mode="json"),
                },
            )
        return response

    def delete_print(self, user: User, print_id: str) -> None:
        membership = self._require_membership(user.id)
        record = self.session.scalar(
            select(RoomDarkroomPrint).where(
                RoomDarkroomPrint.id == print_id,
                RoomDarkroomPrint.couple_id == membership.couple_id,
            )
        )
        if record is None:
            raise APIError(404, "darkroom_print_not_found", "未找到该冲印照片")
        negative_key = record.negative_object_key
        self.session.delete(record)
        self.session.commit()
        if negative_key and self.media_storage is not None:
            still_referenced = self.session.scalar(
                select(RoomDarkroomPrint.id).where(
                    RoomDarkroomPrint.negative_object_key == negative_key
                )
            )
            delete = getattr(self.media_storage, "delete_object", None)
            if still_referenced is None and callable(delete):
                try:
                    delete(object_key=negative_key)
                except Exception:
                    logger.warning("failed to delete negative object %s", negative_key)

        if self.broker is not None:
            self.broker.publish(
                membership.couple_id,
                {
                    "type": "room.print_removed",
                    "data": {"id": print_id},
                },
            )

    def _build_film_rolls(
        self,
        couple_id: str,
        printed_keys: set[str],
    ) -> list[FilmRollResponse]:
        status_cards = list(
            self.session.scalars(
                select(StatusCard)
                .where(
                    StatusCard.couple_id == couple_id,
                    StatusCard.memory_removed_at.is_(None),
                    StatusCard.photo_object_key.is_not(None),
                )
                .order_by(StatusCard.published_at.desc())
                .limit(36)
            )
        )
        image_messages = list(
            self.session.scalars(
                select(Message)
                .where(
                    Message.couple_id == couple_id,
                    Message.memory_removed_at.is_(None),
                    Message.message_type == "image",
                    Message.favorite_at.is_not(None),
                )
                .order_by(Message.created_at.desc())
                .limit(36)
            )
        )

        owner_ids = {card.owner_id for card in status_cards} | {
            msg.sender_id for msg in image_messages
        }
        nicknames = self._owner_nicknames(owner_ids)

        raw_frames: list[tuple[datetime, FilmFrameResponse]] = []
        seen_keys: set[str] = set()
        generations = {"count": 0}

        def _negative(key: str) -> str | None:
            from app.room.negative import negative_cache_key

            cached_key = negative_cache_key(key)
            storage = self.media_storage
            if storage is not None and hasattr(storage, "object_exists"):
                try:
                    if storage.object_exists(object_key=cached_key):
                        return cached_key
                except Exception:
                    pass
            if generations["count"] >= MAX_NEGATIVE_GENERATIONS_PER_GET:
                return None
            generations["count"] += 1
            return ensure_negative_object_key(self.media_storage, key)

        for card in status_cards:
            key = card.photo_object_key
            if not key or key in seen_keys:
                continue
            seen_keys.add(key)
            photo_url = self._download_url(key, couple_id)
            if not photo_url:
                continue
            neg_key = _negative(key)
            published = self._as_utc(card.published_at)
            raw_frames.append(
                (
                    published,
                    FilmFrameResponse(
                        id=f"status:{card.id}",
                        source_type="status_card",
                        source_id=card.id,
                        photo_object_key=key,
                        photo_url=photo_url,
                        negative_url=self._download_url(neg_key, couple_id) if neg_key else None,
                        caption=card.note or "",
                        mood_key=card.emotion,
                        captured_date=published.strftime("%Y-%m-%d"),
                        owner_name=nicknames.get(card.owner_id, "伴侣"),
                        printed=key in printed_keys,
                    ),
                )
            )

        for msg in image_messages:
            metadata = msg.message_metadata or {}
            key = metadata.get("object_key")
            if not isinstance(key, str) or not key or key in seen_keys:
                continue
            seen_keys.add(key)
            photo_url = self._download_url(key, couple_id)
            if not photo_url:
                continue
            neg_key = _negative(key)
            created = self._as_utc(msg.created_at)
            caption = (
                msg.content or str(metadata.get("caption") or metadata.get("memory_body") or "")
            ).strip()
            raw_frames.append(
                (
                    created,
                    FilmFrameResponse(
                        id=f"memory:{msg.id}",
                        source_type="common_memory",
                        source_id=msg.id,
                        photo_object_key=key,
                        photo_url=photo_url,
                        negative_url=self._download_url(neg_key, couple_id) if neg_key else None,
                        caption=caption,
                        mood_key=None,
                        captured_date=created.strftime("%Y-%m-%d"),
                        owner_name=nicknames.get(msg.sender_id, "伴侣"),
                        printed=key in printed_keys,
                    ),
                )
            )

        raw_frames.sort(key=lambda pair: pair[0], reverse=True)
        if not raw_frames:
            return []

        now = self._as_utc(self.clock())
        recent_cutoff = now - timedelta(days=30)
        still_us = [frame for ts, frame in raw_frames if ts >= recent_cutoff]
        slow_days = [frame for ts, frame in raw_frames if ts < recent_cutoff]

        rolls: list[FilmRollResponse] = []
        if still_us:
            rolls.append(
                FilmRollResponse(
                    id="still-us",
                    title="still us",
                    subtitle="近 30 天共同记录的影像",
                    frames=still_us,
                )
            )
        if slow_days:
            rolls.append(
                FilmRollResponse(
                    id="slow-days",
                    title="slow days",
                    subtitle="更早沉淀下来的缓慢时光",
                    frames=slow_days,
                )
            )
        return rolls

    def _get_or_create_room_state(self, couple_id: str) -> CoupleRoomState:
        state = self.session.get(CoupleRoomState, couple_id)
        if state is None:
            state = CoupleRoomState(
                couple_id=couple_id,
                atmosphere="auto",
                updated_at=self._as_utc(self.clock()),
            )
            self.session.add(state)
            self.session.flush()
        return state

    def _compute_partner_in_room(self, couple_id: str, user: User) -> bool:
        if not user.room_copresence_enabled or self.presence is None:
            return False
        return self.presence.is_partner_present(couple_id, user.id)

    def _print_response(self, record: RoomDarkroomPrint) -> DarkroomPrintResponse:
        return DarkroomPrintResponse(
            id=record.id,
            source_type=record.source_type,  # type: ignore[arg-type]
            source_id=record.source_id,
            photo_url=self._download_url(record.photo_object_key, record.couple_id) or "",
            negative_url=(
                self._download_url(record.negative_object_key, record.couple_id)
                if record.negative_object_key
                else None
            ),
            caption=record.caption,
            mood_key=record.mood_key,
            captured_date=record.captured_date,
            wall_slot_index=record.wall_slot_index,
            created_by_user_id=record.created_by_user_id,
            created_at=self._as_utc(record.created_at),
        )

    def _download_url(self, object_key: str | None, couple_id: str) -> str | None:
        if (
            not object_key
            or self.media_storage is None
            or not is_room_photo_key(object_key, couple_id)
        ):
            return None
        return self.media_storage.create_download_url(object_key=object_key)

    def _user_nickname(self, user_id: str | None) -> str | None:
        if not user_id:
            return None
        user = self.session.get(User, user_id)
        if user is None:
            return None
        return user.nickname or user.email.partition("@")[0] or "TA"

    def _owner_nicknames(self, user_ids: set[str]) -> dict[str, str]:
        if not user_ids:
            return {}
        users = self.session.scalars(select(User).where(User.id.in_(user_ids)))
        return {user.id: user.nickname or user.email.partition("@")[0] or "伴侣" for user in users}

    def _require_membership(self, user_id: str) -> CoupleMember:
        membership = self.session.get(CoupleMember, user_id)
        if membership is None:
            raise APIError(403, "not_couple_member", "需要绑定伴侣后才能同步共享房间状态")
        return membership

    @staticmethod
    def _as_utc(value: datetime) -> datetime:
        if value.tzinfo is None:
            return value.replace(tzinfo=UTC)
        return value.astimezone(UTC)
