from datetime import UTC, datetime
from typing import Any

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.common_memories.schemas import (
    CommonMemoryResponse,
    MemoryFilter,
    MemoryKind,
)
from app.errors import APIError
from app.models import CoupleMember, Message, StatusCard, User
from app.storage.object_keys import is_couple_shared_media_key


class CommonMemoryService:
    def __init__(self, session: Session, clock, media_storage=None) -> None:
        self.session = session
        self.clock = clock
        self.media_storage = media_storage

    def list(
        self,
        *,
        user_id: str,
        filter_by: MemoryFilter,
        limit: int = 100,
        cursor: str | None = None,
    ) -> tuple[list[CommonMemoryResponse], str | None]:
        membership = self._require_membership(user_id)
        bounded = max(1, min(limit, 200))
        offset = 0
        if cursor is not None:
            try:
                offset = max(0, int(cursor))
            except ValueError as exc:
                raise APIError(422, "invalid_cursor", "Memory cursor is invalid") from exc
        # Bound each source query; merged page is sliced by cursor offset.
        fetch = offset + bounded + 1
        status_cards = list(
            self.session.scalars(
                select(StatusCard)
                .where(
                    StatusCard.couple_id == membership.couple_id,
                    StatusCard.memory_removed_at.is_(None),
                )
                .order_by(StatusCard.published_at.desc(), StatusCard.id.desc())
                .limit(fetch)
            )
        )
        messages = list(
            self.session.scalars(
                select(Message)
                .where(
                    Message.couple_id == membership.couple_id,
                    Message.memory_removed_at.is_(None),
                    (Message.message_type == "capsule") | Message.favorite_at.is_not(None),
                )
                .order_by(Message.created_at.desc(), Message.id.desc())
                .limit(fetch)
            )
        )
        owner_ids = {card.owner_id for card in status_cards} | {
            message.sender_id for message in messages
        }
        profiles = self._owner_profiles(owner_ids)
        entries = [
            self._status_memory(card, profiles)
            for card in status_cards
            if filter_by in {"all", "status", "favorite"}
            and (filter_by != "favorite" or card.favorite_at is not None)
        ]
        entries.extend(
            self._message_memory(message, profiles, viewer_id=user_id)
            for message in messages
            if filter_by in {"all", "capsule", "favorite"}
            and (filter_by != "capsule" or message.message_type == "capsule")
            and (filter_by != "favorite" or message.favorite_at is not None)
        )
        entries.sort(key=lambda item: (item.created_at, item.id), reverse=True)
        page = entries[offset : offset + bounded]
        has_more = len(entries) > offset + bounded
        return page, (str(offset + bounded) if has_more else None)

    def set_favorite(
        self,
        *,
        user_id: str,
        kind: MemoryKind,
        source_id: str,
        favorite: bool,
    ) -> CommonMemoryResponse:
        membership = self._require_membership(user_id)
        now = self._as_utc(self.clock())
        if kind == "status":
            card = self._status_card(membership.couple_id, source_id)
            card.favorite_at = now if favorite else None
            if favorite:
                card.memory_removed_at = None
            source = card
        else:
            message = self._message(membership.couple_id, source_id)
            if kind == "capsule" and message.message_type != "capsule":
                raise APIError(404, "memory_source_not_found", "Memory source was not found")
            message.favorite_at = now if favorite else None
            if favorite:
                message.memory_removed_at = None
            source = message
        self.session.commit()
        owner_ids = {source.owner_id} if kind == "status" else {source.sender_id}
        profiles = self._owner_profiles(owner_ids)
        return (
            self._status_memory(source, profiles)
            if kind == "status"
            else self._message_memory(source, profiles, viewer_id=user_id)
        )

    def remove(
        self,
        *,
        user_id: str,
        kind: MemoryKind,
        source_id: str,
    ) -> None:
        membership = self._require_membership(user_id)
        now = self._as_utc(self.clock())
        if kind == "status":
            source = self._status_card(membership.couple_id, source_id)
        else:
            source = self._message(membership.couple_id, source_id)
            if kind == "capsule" and source.message_type != "capsule":
                raise APIError(404, "memory_source_not_found", "Memory source was not found")
        if source.memory_removed_at is None:
            source.memory_removed_at = now
            self.session.commit()

    def _status_memory(
        self,
        card: StatusCard,
        profiles: dict[str, tuple[str, str]],
    ) -> CommonMemoryResponse:
        owner_name, avatar_key = profiles.get(card.owner_id, ("伴侣", "lavender"))
        media: dict[str, Any] = {"emotion": card.emotion}
        if (
            is_couple_shared_media_key(card.photo_object_key, card.couple_id)
            and self.media_storage is not None
        ):
            media["url"] = self.media_storage.create_download_url(object_key=card.photo_object_key)
        return CommonMemoryResponse(
            id=f"status:{card.id}",
            source_id=card.id,
            kind="status",
            title=f"{owner_name}的状态",
            body=card.note,
            owner_id=card.owner_id,
            owner_name=owner_name,
            owner_avatar_key=avatar_key,
            created_at=self._as_utc(card.published_at),
            favorite=card.favorite_at is not None,
            has_photo=card.has_photo,
            media=media,
        )

    def set_capsule_state(
        self,
        *,
        user_id: str,
        source_id: str,
        opened: bool | None,
        archived: bool | None,
    ) -> CommonMemoryResponse:
        membership = self._require_membership(user_id)
        message = self._message(membership.couple_id, source_id)
        if message.message_type != "capsule":
            raise APIError(404, "memory_source_not_found", "Memory source was not found")
        if message.sender_id == user_id:
            raise APIError(
                403,
                "capsule_sender_cannot_open",
                "Only the recipient can update capsule state",
            )
        now = self._as_utc(self.clock())
        if opened and message.capsule_opened_at is None:
            message.capsule_opened_at = now
        if archived:
            if message.capsule_opened_at is None:
                message.capsule_opened_at = now
            if message.capsule_archived_at is None:
                message.capsule_archived_at = now
        self.session.commit()
        profiles = self._owner_profiles({message.sender_id})
        return self._message_memory(message, profiles, viewer_id=user_id)

    def _message_memory(
        self,
        message: Message,
        profiles: dict[str, tuple[str, str]],
        viewer_id: str | None = None,
    ) -> CommonMemoryResponse:
        owner_name, avatar_key = profiles.get(message.sender_id, ("伴侣", "lavender"))
        if message.message_type == "capsule":
            kind: MemoryKind = "capsule"
            title = f"{owner_name}的情感胶囊"
        else:
            kind = "message"
            type_label = {
                "image": "图片",
                "file": "文件",
                "sticker": "表情",
                "voice": "语音",
                "video": "视频",
            }.get(message.message_type, "一句话")
            title = f"你们收藏的{type_label}"
        # Capsule secrecy: recipient gets meta info only until unsealed
        # (no body, no voice URL); sender always sees their own.
        sealed = viewer_id is not None and message.capsule_sealed_for(viewer_id)
        metadata = message.message_metadata
        media_keys = {
            "content_type",
            "size_bytes",
            "duration_ms",
        }
        if message.message_type != "image" and not sealed:
            media_keys.add("file_name")
        media = {key: value for key, value in metadata.items() if key in media_keys}
        object_key = metadata.get("object_key")
        if (
            not sealed
            and self.media_storage is not None
            and is_couple_shared_media_key(object_key, message.couple_id)
        ):
            media["url"] = self.media_storage.create_download_url(object_key=object_key)
        if "url" not in media and message.message_type != "capsule":
            media = {}
        media = media or None
        fallback_body = str(
            metadata.get("memory_body")
            or (metadata.get("file_name") if message.message_type == "file" else None)
            or metadata.get("caption")
            or ""
        )
        return CommonMemoryResponse(
            id=f"{kind}:{message.id}",
            source_id=message.id,
            kind=kind,
            title=title,
            body="" if sealed else (message.content or fallback_body),
            owner_id=message.sender_id,
            owner_name=owner_name,
            owner_avatar_key=avatar_key,
            created_at=self._as_utc(message.created_at),
            favorite=message.favorite_at is not None,
            media=media,
            capsule_opened=message.capsule_opened_at is not None,
            capsule_opened_at=(
                self._as_utc(message.capsule_opened_at)
                if message.capsule_opened_at is not None
                and viewer_id is not None
                and viewer_id != message.sender_id
                else None
            ),
            capsule_archived=message.capsule_archived_at is not None,
        )

    def _status_card(self, couple_id: str, source_id: str) -> StatusCard:
        card = self.session.scalar(
            select(StatusCard).where(
                StatusCard.id == source_id,
                StatusCard.couple_id == couple_id,
            )
        )
        if card is None:
            raise APIError(404, "memory_source_not_found", "Memory source was not found")
        return card

    def _message(self, couple_id: str, source_id: str) -> Message:
        message = self.session.scalar(
            select(Message).where(
                Message.id == source_id,
                Message.couple_id == couple_id,
            )
        )
        if message is None:
            raise APIError(404, "memory_source_not_found", "Memory source was not found")
        return message

    def _owner_profiles(self, user_ids: set[str]) -> dict[str, tuple[str, str]]:
        if not user_ids:
            return {}
        users = self.session.scalars(select(User).where(User.id.in_(user_ids)))
        return {
            user.id: (
                user.nickname or user.email.partition("@")[0] or user.email,
                user.avatar_key or "lavender",
            )
            for user in users
        }

    def _require_membership(self, user_id: str) -> CoupleMember:
        membership = self.session.get(CoupleMember, user_id)
        if membership is None:
            raise APIError(403, "not_couple_member", "Couple membership is required")
        return membership

    @staticmethod
    def _as_utc(value: datetime) -> datetime:
        if value.tzinfo is None:
            return value.replace(tzinfo=UTC)
        return value.astimezone(UTC)
