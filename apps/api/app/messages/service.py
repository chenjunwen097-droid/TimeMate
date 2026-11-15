from datetime import UTC, datetime
from uuid import uuid4

from sqlalchemy import or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, selectinload

from app.errors import APIError
from app.models import CoupleMember, Message, MessageRead


class MessageService:
    def __init__(self, session: Session) -> None:
        self.session = session

    def send(
        self,
        *,
        user_id: str,
        content: str,
        idempotency_key: str,
    ) -> Message:
        membership = self._require_membership(user_id)
        existing = self.session.scalar(
            select(Message).where(
                Message.couple_id == membership.couple_id,
                Message.sender_id == user_id,
                Message.idempotency_key == idempotency_key,
            )
        )
        if existing is not None:
            return self._validate_replay(existing, content)

        message = Message(
            id=str(uuid4()),
            couple_id=membership.couple_id,
            sender_id=user_id,
            content=content,
            message_type="text",
            idempotency_key=idempotency_key,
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
            return self._validate_replay(existing, content)
        return message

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
            .where(Message.couple_id == membership.couple_id)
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

    def _require_membership(self, user_id: str) -> CoupleMember:
        membership = self.session.get(CoupleMember, user_id)
        if membership is None:
            raise APIError(403, "not_couple_member", "Couple membership is required")
        return membership

    def _message_for_member(self, user_id: str, message_id: str) -> Message:
        membership = self.session.get(CoupleMember, user_id)
        if membership is None:
            raise self._message_not_found()
        message = self.session.scalar(
            select(Message)
            .where(
                Message.id == message_id,
                Message.couple_id == membership.couple_id,
            )
            .options(selectinload(Message.understanding_feedback))
        )
        if message is None:
            raise self._message_not_found()
        return message

    def _validate_replay(self, message: Message, content: str) -> Message:
        if message.content != content or message.message_type != "text":
            raise APIError(
                409,
                "idempotency_conflict",
                "Idempotency key was already used for different content",
            )
        return message

    @staticmethod
    def _message_not_found() -> APIError:
        return APIError(404, "message_not_found", "Message not found")
