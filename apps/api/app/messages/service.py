import json
from collections.abc import Callable
from datetime import UTC, datetime
from typing import Any
from uuid import uuid4

from sqlalchemy import exists, func, or_, select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, selectinload

from app.errors import APIError
from app.models import AssistantEpisode, CoupleMember, Message, MessageDeletion, MessageRead
from app.storage.object_keys import (
    is_couple_shared_media_key,
    sanitize_client_message_metadata,
)


class MessageService:
    def __init__(self, session: Session) -> None:
        self.session = session

    def send(
        self,
        *,
        user_id: str,
        content: str,
        idempotency_key: str,
        message_type: str = "text",
        metadata: dict[str, Any] | None = None,
        reply_to_id: str | None = None,
    ) -> Message:
        message, _created = self.send_result(
            user_id=user_id,
            content=content,
            idempotency_key=idempotency_key,
            message_type=message_type,
            metadata=metadata,
            reply_to_id=reply_to_id,
        )
        return message

    def send_result(
        self,
        *,
        user_id: str,
        content: str,
        idempotency_key: str,
        message_type: str = "text",
        metadata: dict[str, Any] | None = None,
        reply_to_id: str | None = None,
    ) -> tuple[Message, bool]:
        membership = self._require_membership(user_id)
        normalized_metadata = sanitize_client_message_metadata(
            metadata, couple_id=membership.couple_id
        )
        if reply_to_id is not None:
            self._message_for_member(user_id, reply_to_id)
        existing = self.session.scalar(
            select(Message).where(
                Message.couple_id == membership.couple_id,
                Message.sender_id == user_id,
                Message.idempotency_key == idempotency_key,
            )
        )
        if existing is not None:
            return (
                self._validate_replay(
                    existing,
                    content,
                    message_type,
                    normalized_metadata,
                    reply_to_id,
                ),
                False,
            )

        message = Message(
            id=str(uuid4()),
            couple_id=membership.couple_id,
            sender_id=user_id,
            content=content,
            message_type=message_type,
            metadata_json=json.dumps(
                normalized_metadata,
                ensure_ascii=False,
                separators=(",", ":"),
            ),
            idempotency_key=idempotency_key,
            reply_to_id=reply_to_id,
            created_at=datetime.now(UTC),
        )
        self.session.add(message)
        try:
            self.session.commit()
        except IntegrityError as exception:
            self.session.rollback()
            existing = self.session.scalar(
                select(Message).where(
                    Message.couple_id == membership.couple_id,
                    Message.sender_id == user_id,
                    Message.idempotency_key == idempotency_key,
                )
            )
            if existing is None:
                raise APIError(
                    409, "message_conflict", "Message could not be stored"
                ) from exception
            return (
                self._validate_replay(
                    existing,
                    content,
                    message_type,
                    normalized_metadata,
                    reply_to_id,
                ),
                False,
            )
        return message, True

    def list_page(
        self,
        *,
        user_id: str,
        limit: int,
        cursor: str | None,
    ) -> tuple[list[Message], str | None]:
        membership = self._require_membership(user_id)
        query = (
            select(Message)
            .where(
                Message.couple_id == membership.couple_id,
                ~exists().where(
                    MessageDeletion.message_id == Message.id,
                    MessageDeletion.user_id == user_id,
                ),
            )
            .options(selectinload(Message.understanding_feedback))
        )
        if cursor is not None:
            cursor_message = self.session.scalar(
                select(Message).where(
                    Message.id == cursor,
                    Message.couple_id == membership.couple_id,
                )
            )
            if cursor_message is None:
                raise APIError(422, "invalid_cursor", "Message cursor is invalid")
            query = query.where(
                or_(
                    Message.created_at < cursor_message.created_at,
                    (Message.created_at == cursor_message.created_at)
                    & (Message.id < cursor_message.id),
                )
            )

        rows = self.session.scalars(
            query.order_by(Message.created_at.desc(), Message.id.desc()).limit(limit + 1)
        ).all()
        has_more = len(rows) > limit
        items = list(reversed(rows[:limit]))
        next_cursor = items[0].id if has_more and items else None
        return items, next_cursor

    def detail(self, *, user_id: str, message_id: str) -> Message:
        return self._message_for_member(user_id, message_id)

    def open_capsule(self, *, user_id: str, message_id: str) -> Message:
        """Unseal: recipient-only, records first opened_at, idempotent."""
        message = self._message_for_member(user_id, message_id)
        if message.message_type != "capsule":
            raise APIError(422, "message_not_capsule", "Only capsules can be unsealed")
        if message.sender_id == user_id:
            raise APIError(
                403,
                "capsule_sender_cannot_open",
                "Only the recipient can unseal a capsule",
            )
        if message.recalled_at is not None and message.capsule_opened_at is None:
            raise APIError(409, "capsule_recalled", "Recalled capsules cannot be unsealed")
        if message.capsule_opened_at is None:
            message.capsule_opened_at = datetime.now(UTC)
            self.session.commit()
        return message

    def chat_summary(self, *, user_id: str) -> tuple[Message | None, int]:
        membership = self._require_membership(user_id)
        latest = self.session.scalar(
            select(Message)
            .where(
                Message.couple_id == membership.couple_id,
                ~exists().where(
                    MessageDeletion.message_id == Message.id,
                    MessageDeletion.user_id == user_id,
                ),
            )
            .order_by(Message.created_at.desc(), Message.id.desc())
            .limit(1)
        )
        unread_count = self.session.scalar(
            select(func.count())
            .select_from(Message)
            .where(
                Message.couple_id == membership.couple_id,
                Message.sender_id != user_id,
                ~exists().where(
                    MessageDeletion.message_id == Message.id,
                    MessageDeletion.user_id == user_id,
                ),
                ~exists().where(
                    MessageRead.message_id == Message.id,
                    MessageRead.reader_id == user_id,
                ),
            )
        )
        return latest, int(unread_count or 0)

    # NOTE (挂起): edit 时间窗无产品定义，待 Williams 拍板；暂不限制。
    def edit(self, *, user_id: str, message_id: str, content: str) -> Message:
        message = self._message_for_member(user_id, message_id)
        self._require_sender(message, user_id)
        if message.recalled_at is not None:
            raise APIError(409, "message_recalled", "Recalled messages cannot be edited")
        if message.message_type != "text":
            raise APIError(
                409,
                "message_type_not_editable",
                "Only text messages can be edited",
            )
        message.content = content
        message.edited_at = datetime.now(UTC)
        self.session.commit()
        return message

    # NOTE (挂起): favorite 现为共享字段（任一方取消对双方生效，且与共同
    # 回忆共用 favorite_at）。个人化需新表+语义拍板，待 Williams 决定。
    def set_favorite(
        self,
        *,
        user_id: str,
        message_id: str,
        favorite: bool,
    ) -> Message:
        message = self._message_for_member(user_id, message_id)
        message.favorite_at = datetime.now(UTC) if favorite else None
        if favorite:
            message.memory_removed_at = None
        self.session.commit()
        return message

    def delete_for_me(self, *, user_id: str, message_id: str) -> None:
        message = self._message_for_member(user_id, message_id, include_deleted=True)
        deletion = self.session.get(MessageDeletion, (message.id, user_id))
        if deletion is not None:
            return
        self.session.add(
            MessageDeletion(
                message_id=message.id,
                user_id=user_id,
                deleted_at=datetime.now(UTC),
            )
        )
        try:
            self.session.commit()
        except IntegrityError:
            self.session.rollback()

    def recall(self, *, user_id: str, message_id: str) -> Message:
        message = self._message_for_member(user_id, message_id, include_deleted=True)
        self._require_sender(message, user_id)
        if message.recalled_at is None:
            if message.message_type == "capsule" or message.favorite_at is not None:
                metadata = message.message_metadata
                metadata["memory_body"] = message.content
                message.metadata_json = json.dumps(
                    metadata,
                    ensure_ascii=False,
                    separators=(",", ":"),
                )
            message.recalled_at = datetime.now(UTC)
            message.content = ""
            # Anchor copies must not outlive a recall.
            self.session.execute(
                update(AssistantEpisode)
                .where(AssistantEpisode.anchor_message_id == message.id)
                .values(
                    anchor_message_id=None,
                    anchor_preview=None,
                    anchor_sender_role=None,
                    anchor_image_caption=None,
                )
            )
            self.session.commit()
        return message

    def mark_read(self, *, user_id: str, message_id: str) -> MessageRead:
        message = self._message_for_member(user_id, message_id)
        existing = self.session.get(MessageRead, (message.id, user_id))
        if existing is not None:
            return existing

        read_event = MessageRead(
            message_id=message.id,
            reader_id=user_id,
            read_at=datetime.now(UTC),
        )
        self.session.add(read_event)
        try:
            self.session.commit()
        except IntegrityError:
            self.session.rollback()
            existing = self.session.get(MessageRead, (message.id, user_id))
            if existing is None:
                raise
            return existing
        return read_event

    def mark_read_batch(
        self, *, user_id: str, message_ids: list[str]
    ) -> tuple[str, list[MessageRead]]:
        """I17: one request for a page of reads. Own/unknown/other-couple
        ids are ignored; already-read ids are not re-marked."""
        membership = self._require_membership(user_id)
        unique_ids = list(dict.fromkeys(message_ids))[:200]
        if not unique_ids:
            return membership.couple_id, []
        messages = self.session.scalars(
            select(Message).where(
                Message.id.in_(unique_ids),
                Message.couple_id == membership.couple_id,
                Message.sender_id != user_id,
            )
        ).all()
        existing = (
            {
                row.message_id
                for row in self.session.scalars(
                    select(MessageRead).where(
                        MessageRead.reader_id == user_id,
                        MessageRead.message_id.in_([m.id for m in messages]),
                    )
                )
            }
            if messages
            else set()
        )
        now = datetime.now(UTC)
        created = [
            MessageRead(message_id=m.id, reader_id=user_id, read_at=now)
            for m in messages
            if m.id not in existing
        ]
        self.session.add_all(created)
        try:
            self.session.commit()
        except IntegrityError:
            self.session.rollback()
            return membership.couple_id, []
        return membership.couple_id, created

    def transcribe_voice_message(
        self,
        *,
        user_id: str,
        message_id: str,
        audio_storage: Any,
        speech_provider: Any,
        on_transcript_persisted: Callable[[str, str], None] | None = None,
    ) -> str:
        message = self._message_for_member(user_id, message_id)
        if message.recalled_at is not None or message.message_type != "voice":
            raise APIError(
                422,
                "message_not_voice",
                "Only active voice messages can be transcribed",
            )
        meta = dict(message.message_metadata)
        cached = meta.get("transcript")
        if isinstance(cached, str) and cached.strip():
            return cached.strip()

        object_key = meta.get("object_key")
        content_type = meta.get("content_type")
        safe_type = content_type if isinstance(content_type, str) and content_type else "audio/m4a"
        if (
            not is_couple_shared_media_key(object_key, message.couple_id)
            or audio_storage is None
            or speech_provider is None
        ):
            raise APIError(
                409,
                "voice_audio_unavailable",
                "Voice audio object is unavailable",
            )

        try:
            audio_bytes = audio_storage.download(object_key)
            raw = speech_provider.transcribe(audio_bytes, safe_type)
            text = (raw.text if hasattr(raw, "text") else raw.get("text", "")).strip()
        except APIError:
            raise
        except Exception as exception:
            raise APIError(
                502,
                "transcription_failed",
                "Voice message could not be transcribed",
            ) from exception

        if not text:
            raise APIError(
                502,
                "transcription_failed",
                "Voice message could not be transcribed",
            )

        meta["transcript"] = text
        message.metadata_json = json.dumps(
            meta,
            ensure_ascii=False,
            separators=(",", ":"),
        )
        self.session.commit()
        if on_transcript_persisted is not None:
            try:
                on_transcript_persisted(message.id, text)
            except Exception:
                pass
        return text

    def _require_membership(self, user_id: str) -> CoupleMember:
        membership = self.session.get(CoupleMember, user_id)
        if membership is None:
            raise APIError(403, "not_couple_member", "Couple membership is required")
        return membership

    def _message_for_member(
        self, user_id: str, message_id: str, *, include_deleted: bool = False
    ) -> Message:
        membership = self.session.get(CoupleMember, user_id)
        if membership is None:
            raise self._message_not_found()
        query = select(Message).where(
            Message.id == message_id,
            Message.couple_id == membership.couple_id,
        )
        if not include_deleted:
            # delete-for-me means invisible everywhere for that user
            # (detail/edit/favorite/read/transcribe/reply target).
            query = query.where(
                ~exists().where(
                    MessageDeletion.message_id == Message.id,
                    MessageDeletion.user_id == user_id,
                )
            )
        message = self.session.scalar(query.options(selectinload(Message.understanding_feedback)))
        if message is None:
            raise self._message_not_found()
        return message

    def _validate_replay(
        self,
        message: Message,
        content: str,
        message_type: str,
        metadata: dict[str, Any],
        reply_to_id: str | None,
    ) -> Message:
        if message.recalled_at is not None or message.edited_at is not None:
            # Content legitimately changed after first send; replaying the
            # original payload is still the same message, not a conflict.
            if message.message_type != message_type or message.reply_to_id != reply_to_id:
                raise APIError(
                    409,
                    "idempotency_conflict",
                    "Idempotency key was already used for different content",
                )
            return message
        if (
            message.content != content
            or message.message_type != message_type
            or message.message_metadata != metadata
            or message.reply_to_id != reply_to_id
        ):
            raise APIError(
                409,
                "idempotency_conflict",
                "Idempotency key was already used for different content",
            )
        return message

    @staticmethod
    def _message_not_found() -> APIError:
        return APIError(404, "message_not_found", "Message not found")

    @staticmethod
    def _require_sender(message: Message, user_id: str) -> None:
        if message.sender_id != user_id:
            raise APIError(
                403,
                "message_sender_required",
                "Only the sender can perform this action",
            )
