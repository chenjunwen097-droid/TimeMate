import asyncio
from contextlib import suppress
from typing import Annotated, Any

from fastapi import APIRouter, Header, Query, Request, WebSocket, WebSocketDisconnect, status

from app.auth.dependencies import CurrentUser, SessionDependency
from app.messages.schemas import (
    MessageListResponse,
    MessageReadResponse,
    MessageResponse,
    SendMessageRequest,
)
from app.messages.service import MessageService
from app.models import CoupleMember
from app.realtime.auth import authenticate_websocket
from app.realtime.broker import CoupleEventBroker
from app.understanding_feedback.schemas import UnderstandingFeedbackResponse

router = APIRouter(prefix="/messages", tags=["messages"])
IdempotencyKey = Annotated[
    str,
    Header(alias="Idempotency-Key", min_length=8, max_length=128),
]


def _message_response(message, *, include_feedback: bool = True) -> MessageResponse:
    return MessageResponse(
        id=message.id,
        couple_id=message.couple_id,
        sender_id=message.sender_id,
        content=message.content,
        message_type=message.message_type,
        created_at=message.created_at,
        understanding_feedback=(
            None
            if not include_feedback or message.understanding_feedback is None
            else UnderstandingFeedbackResponse.from_record(message.understanding_feedback)
        ),
    )


def _message_event(message) -> dict[str, Any]:
    return {
        "type": "message.new",
        "data": _message_response(message, include_feedback=False).model_dump(mode="json"),
    }


def _read_event(read_event) -> dict[str, Any]:
    return {
        "type": "message.read",
        "data": MessageReadResponse(
            message_id=read_event.message_id,
            reader_id=read_event.reader_id,
            read_at=read_event.read_at,
        ).model_dump(mode="json"),
    }


async def _forward_events(
    websocket: WebSocket,
    queue: asyncio.Queue[dict[str, Any]],
) -> None:
    while True:
        await websocket.send_json(await queue.get())


@router.websocket("/live/{couple_id}")
async def live_messages(websocket: WebSocket, couple_id: str) -> None:
    session_factory = websocket.app.state.session_factory
    with session_factory() as session:
        user = authenticate_websocket(
            session,
            websocket.app.state.settings,
            websocket.headers.get("authorization"),
        )
        membership = session.get(CoupleMember, user.id) if user is not None else None

    if user is None:
        await websocket.accept()
        await websocket.close(code=4401)
        return
    if membership is None or membership.couple_id != couple_id:
        await websocket.accept()
        await websocket.close(code=4403)
        return

    await websocket.accept()
    broker: CoupleEventBroker = websocket.app.state.realtime_broker
    token, queue = broker.subscribe(couple_id, asyncio.get_running_loop())
    sender = asyncio.create_task(_forward_events(websocket, queue))
    try:
        while True:
            payload = await websocket.receive_text()
            if payload == "ping":
                await websocket.send_json({"type": "pong"})
    except WebSocketDisconnect:
        return
    finally:
        sender.cancel()
        with suppress(asyncio.CancelledError):
            await sender
        broker.unsubscribe(couple_id, token)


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
    request: Request,
) -> MessageResponse:
    message = MessageService(session).send(
        user_id=user.id,
        content=payload.content,
        idempotency_key=idempotency_key,
    )
    broker: CoupleEventBroker = request.app.state.realtime_broker
    broker.publish(message.couple_id, _message_event(message))
    return _message_response(message, include_feedback=False)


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
    request: Request,
) -> MessageReadResponse:
    read_event = MessageService(session).mark_read(
        user_id=user.id,
        message_id=message_id,
    )
    message = MessageService(session).detail(user_id=user.id, message_id=message_id)
    broker: CoupleEventBroker = request.app.state.realtime_broker
    broker.publish(message.couple_id, _read_event(read_event))
    return MessageReadResponse(
        message_id=read_event.message_id,
        reader_id=read_event.reader_id,
        read_at=read_event.read_at,
    )
