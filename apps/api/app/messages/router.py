from typing import Annotated

from fastapi import APIRouter, Header, Query, status

from app.auth.dependencies import CurrentUser, SessionDependency
from app.messages.schemas import (
    MessageListResponse,
    MessageReadResponse,
    MessageResponse,
    SendMessageRequest,
)
from app.messages.service import MessageService

router = APIRouter(prefix="/messages", tags=["messages"])
IdempotencyKey = Annotated[
    str,
    Header(alias="Idempotency-Key", min_length=8, max_length=128),
]


def _message_response(message) -> MessageResponse:
    return MessageResponse(
        id=message.id,
        couple_id=message.couple_id,
        sender_id=message.sender_id,
        content=message.content,
        message_type=message.message_type,
        created_at=message.created_at,
    )


@router.post(
    "",
    response_model=MessageResponse,
    status_code=status.HTTP_201_CREATED,
)
def send_message(
    payload: SendMessageRequest,
    idempotency_key: IdempotencyKey,
    user: CurrentUser,
    session: SessionDependency,
) -> MessageResponse:
    message = MessageService(session).send(
        user_id=user.id,
        content=payload.content,
        idempotency_key=idempotency_key,
    )
    return _message_response(message)


@router.get("", response_model=MessageListResponse)
def list_messages(
    user: CurrentUser,
    session: SessionDependency,
    limit: Annotated[int, Query(ge=1, le=100)] = 30,
    cursor: str | None = None,
) -> MessageListResponse:
    items, next_cursor = MessageService(session).list_page(
        user_id=user.id,
        limit=limit,
        cursor=cursor,
    )
    return MessageListResponse(
        items=[_message_response(message) for message in items],
        next_cursor=next_cursor,
    )


@router.get("/{message_id}", response_model=MessageResponse)
def message_detail(
    message_id: str,
    user: CurrentUser,
    session: SessionDependency,
) -> MessageResponse:
    message = MessageService(session).detail(user_id=user.id, message_id=message_id)
    return _message_response(message)


@router.post("/{message_id}/read", response_model=MessageReadResponse)
def mark_message_read(
    message_id: str,
    user: CurrentUser,
    session: SessionDependency,
) -> MessageReadResponse:
    read_event = MessageService(session).mark_read(
        user_id=user.id,
        message_id=message_id,
    )
    return MessageReadResponse(
        message_id=read_event.message_id,
        reader_id=read_event.reader_id,
        read_at=read_event.read_at,
    )
