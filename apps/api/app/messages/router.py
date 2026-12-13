import asyncio
import logging
from contextlib import suppress
from typing import Annotated, Any, Literal

from fastapi import (
    APIRouter,
    BackgroundTasks,
    Header,
    Query,
    Request,
    Response,
    WebSocket,
    WebSocketDisconnect,
    status,
)

from app.ai.harness import MaMaiHarness
from app.auth.dependencies import CurrentUser, SessionDependency
from app.messages.schemas import (
    BatchReadRequest,
    BatchReadResponse,
    ChatSummaryResponse,
    EditMessageRequest,
    FavoriteMessageRequest,
    MessageListResponse,
    MessageReadResponse,
    MessageReplyPreview,
    MessageResponse,
    MessageTranscriptResponse,
    SendMessageRequest,
)
from app.messages.service import MessageService
from app.models import CoupleMember
from app.monitoring.service import MonitoringService
from app.push.service import notify_partner_in_background
from app.realtime.auth import (
    authenticate_websocket_with_claims,
    monitoring_consent_active,
    websocket_still_authorized,
)
from app.realtime.broker import CoupleEventBroker
from app.storage.object_keys import is_couple_shared_media_key
from app.understanding_feedback.schemas import UnderstandingFeedbackResponse

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/messages", tags=["messages"])
IdempotencyKey = Annotated[
    str,
    Header(alias="Idempotency-Key", min_length=8, max_length=128),
]


def _message_response(
    message,
    *,
    viewer_id: str | None = None,
    include_feedback: bool = True,
    media_storage=None,
) -> MessageResponse:
    # Capsule secrecy: an unopened capsule ships meta info only to the
    # recipient (no text, no voice URL); the sender always sees their own.
    # viewer_id=None builds the canonical WS event, sealed per-viewer in
    # _seal_event_for_viewer before it reaches a socket.
    sealed = viewer_id is not None and message.capsule_sealed_for(viewer_id)
    metadata = dict(message.message_metadata)
    object_key = metadata.pop("object_key", None)
    metadata.pop("transcript", None)
    metadata.pop("vocal_emotion", None)
    metadata.pop("background_vocal_emotion_checked", None)
    # Server-reserved fields: memory_body keeps a recalled favorite/capsule
    # body for common memories only; it must never reach either partner via
    # list/detail/summary/WS responses (B2).
    metadata.pop("memory_body", None)
    metadata.pop("caption", None)
    metadata.pop("url", None)
    if sealed:
        metadata.pop("file_name", None)
    elif media_storage is not None and is_couple_shared_media_key(object_key, message.couple_id):
        metadata["url"] = media_storage.create_download_url(object_key=object_key)
    reply = message.reply_to
    reply_sealed = (
        viewer_id is not None and reply is not None and reply.capsule_sealed_for(viewer_id)
    )
    return MessageResponse(
        id=message.id,
        couple_id=message.couple_id,
        sender_id=message.sender_id,
        content="" if sealed else message.content,
        message_type=message.message_type,
        metadata=metadata,
        reply_to=(
            None
            if reply is None
            else MessageReplyPreview(
                id=reply.id,
                sender_id=reply.sender_id,
                content="" if reply_sealed else reply.content,
                message_type=reply.message_type,
                recalled_at=reply.recalled_at,
                capsule_opened=reply.capsule_opened,
            )
        ),
        favorite=message.favorite_at is not None,
        capsule_opened=message.capsule_opened,
        capsule_sealed=sealed,
        created_at=message.created_at,
        edited_at=message.edited_at,
        recalled_at=message.recalled_at,
        understanding_feedback=(
            None
            if not include_feedback or message.understanding_feedback is None
            else UnderstandingFeedbackResponse.from_record(message.understanding_feedback)
        ),
    )


def _message_event(message, media_storage=None) -> dict[str, Any]:
    return {
        "type": "message.new",
        "data": _message_response(
            message,
            include_feedback=False,
            media_storage=media_storage,
        ).model_dump(mode="json"),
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


def _seal_event_for_viewer(event: dict[str, Any], viewer_id: str) -> dict[str, Any]:
    """WS events are broadcast to both partners; seal unopened capsule
    content for the recipient socket only (sender keeps full content)."""
    if event.get("type") != "message.new" or not isinstance(event.get("data"), dict):
        return event
    data = event["data"]
    reply = data.get("reply_to") if isinstance(data.get("reply_to"), dict) else None
    seal_main = (
        data.get("message_type") == "capsule"
        and not data.get("capsule_opened")
        and data.get("sender_id") != viewer_id
    )
    seal_reply = (
        reply is not None
        and reply.get("message_type") == "capsule"
        and not reply.get("capsule_opened")
        and reply.get("sender_id") != viewer_id
    )
    if not seal_main and not seal_reply:
        return event
    data = dict(data)
    if seal_main:
        metadata = dict(data.get("metadata") or {})
        metadata.pop("url", None)
        metadata.pop("file_name", None)
        data.update(content="", metadata=metadata, capsule_sealed=True)
    if seal_reply and reply is not None:
        data["reply_to"] = {**reply, "content": ""}
    return {**event, "data": data}


async def _forward_events(
    websocket: WebSocket,
    queue: asyncio.Queue[dict[str, Any]],
    authorize_event=None,
    viewer_id: str | None = None,
) -> None:
    while True:
        event = await queue.get()
        if authorize_event is not None and not authorize_event(event):
            continue
        if viewer_id is not None:
            event = _seal_event_for_viewer(event, viewer_id)
        await websocket.send_json(event)


@router.websocket("/live/{couple_id}")
async def live_messages(websocket: WebSocket, couple_id: str) -> None:
    session_factory = websocket.app.state.session_factory
    requested_protocols = tuple(
        protocol.strip()
        for protocol in websocket.headers.get(
            "sec-websocket-protocol",
            "",
        ).split(",")
        if protocol.strip()
    )
    accepted_protocol = "timemate" if "timemate" in requested_protocols else None
    with session_factory() as session:
        user, token_exp = authenticate_websocket_with_claims(
            session,
            websocket.app.state.settings,
            websocket.headers.get("authorization"),
            requested_protocols,
        )
        membership = session.get(CoupleMember, user.id) if user is not None else None

    if user is None:
        await websocket.accept(subprotocol=accepted_protocol)
        await websocket.close(code=4401)
        return
    if membership is None or membership.couple_id != couple_id:
        await websocket.accept(subprotocol=accepted_protocol)
        await websocket.close(code=4403)
        return

    broker: CoupleEventBroker = websocket.app.state.realtime_broker
    since_seq_raw = websocket.query_params.get("since_seq")
    since_seq = int(since_seq_raw) if since_seq_raw and since_seq_raw.isdigit() else None
    # Subscribe before accept so events published in the window between the
    # client seeing the connection open and the handler resuming (message
    # and doll_light alike) are queued instead of dropped.
    token, queue = broker.subscribe(
        couple_id, asyncio.get_running_loop(), since_seq=since_seq, user_id=user.id
    )

    def _authorize(event: dict[str, Any]) -> bool:
        # Consent withdrawal mid-connection stops relationship cards.
        if str(event.get("type", "")).startswith("relationship."):
            return monitoring_consent_active(session_factory, couple_id=couple_id)
        return True

    try:
        await websocket.accept(subprotocol=accepted_protocol)
        sender = asyncio.create_task(
            _forward_events(websocket, queue, _authorize, viewer_id=user.id)
        )
        try:
            while True:
                try:
                    payload = await asyncio.wait_for(websocket.receive_text(), timeout=30)
                except TimeoutError:
                    if not websocket_still_authorized(
                        session_factory,
                        user_id=user.id,
                        couple_id=couple_id,
                        token_exp=token_exp,
                    ):
                        await websocket.close(code=4401)
                        return
                    continue
                if payload == "ping":
                    await websocket.send_json({"type": "pong"})
        except WebSocketDisconnect:
            return
        finally:
            sender.cancel()
            with suppress(asyncio.CancelledError):
                await sender
    finally:
        broker.unsubscribe(couple_id, token)


def _run_monitoring_hook(
    session_factory,
    harness: MaMaiHarness,
    broker: CoupleEventBroker,
    clock,
    message_id: str,
) -> None:
    try:
        with session_factory() as monitoring_session:
            MonitoringService(monitoring_session, harness, clock=clock).on_authorized_message_saved(
                message_id,
                broker=broker,
            )
    except Exception:
        logger.exception("monitoring hook failed for message %s", message_id)
        return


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
    background_tasks: BackgroundTasks,
) -> MessageResponse:
    message, created = MessageService(session).send_result(
        user_id=user.id,
        content=payload.content,
        idempotency_key=idempotency_key,
        message_type=payload.message_type,
        metadata=payload.metadata,
        reply_to_id=payload.reply_to_id,
    )
    broker: CoupleEventBroker = request.app.state.realtime_broker
    if created:  # idempotent replay must not re-publish or re-trigger monitoring
        broker.publish(
            message.couple_id,
            _message_event(message, request.app.state.media_storage),
        )
        background_tasks.add_task(
            notify_partner_in_background,
            request.app.state.session_factory,
            request.app.state.push_sender,
            sender_user_id=user.id,
            kind="capsule" if message.message_type == "capsule" else "chat",
            is_online=broker.has_user,
        )
        background_tasks.add_task(
            _run_monitoring_hook,
            request.app.state.session_factory,
            request.app.state.ai_harness,
            broker,
            getattr(request.app.state, "monitoring_clock", None),
            message.id,
        )
    return _message_response(
        message,
        viewer_id=user.id,
        include_feedback=False,
        media_storage=request.app.state.media_storage,
    )


@router.get("", response_model=MessageListResponse)
def list_messages(
    user: CurrentUser,
    session: SessionDependency,
    request: Request,
    limit: Annotated[int, Query(ge=1, le=100)] = 30,
    cursor: str | None = None,
) -> MessageListResponse:
    items, next_cursor = MessageService(session).list_page(
        user_id=user.id,
        limit=limit,
        cursor=cursor,
    )
    return MessageListResponse(
        items=[
            _message_response(
                message,
                viewer_id=user.id,
                media_storage=request.app.state.media_storage,
            )
            for message in items
        ],
        next_cursor=next_cursor,
    )


@router.get("/summary", response_model=ChatSummaryResponse)
def chat_summary(
    user: CurrentUser,
    session: SessionDependency,
    request: Request,
) -> ChatSummaryResponse:
    latest, unread_count = MessageService(session).chat_summary(user_id=user.id)
    return ChatSummaryResponse(
        latest=None
        if latest is None
        else _message_response(
            latest,
            viewer_id=user.id,
            include_feedback=False,
            media_storage=request.app.state.media_storage,
        ),
        unread_count=unread_count,
    )


@router.get("/{message_id}", response_model=MessageResponse)
def message_detail(
    message_id: str,
    user: CurrentUser,
    session: SessionDependency,
    request: Request,
) -> MessageResponse:
    message = MessageService(session).detail(user_id=user.id, message_id=message_id)
    return _message_response(
        message,
        viewer_id=user.id,
        media_storage=request.app.state.media_storage,
    )


@router.post("/{message_id}/capsule/open", response_model=MessageResponse)
def open_capsule(
    message_id: str,
    user: CurrentUser,
    session: SessionDependency,
    request: Request,
) -> MessageResponse:
    """Unseal a capsule: recipient-only; records opened_at, then reveals."""
    message = MessageService(session).open_capsule(
        user_id=user.id,
        message_id=message_id,
    )
    broker: CoupleEventBroker = request.app.state.realtime_broker
    broker.publish(
        message.couple_id,
        _message_event(message, request.app.state.media_storage),
    )
    return _message_response(
        message,
        viewer_id=user.id,
        include_feedback=False,
        media_storage=request.app.state.media_storage,
    )


@router.patch("/{message_id}", response_model=MessageResponse)
def edit_message(
    message_id: str,
    payload: EditMessageRequest,
    user: CurrentUser,
    session: SessionDependency,
    request: Request,
) -> MessageResponse:
    message = MessageService(session).edit(
        user_id=user.id,
        message_id=message_id,
        content=payload.content,
    )
    broker: CoupleEventBroker = request.app.state.realtime_broker
    broker.publish(
        message.couple_id,
        _message_event(message, request.app.state.media_storage),
    )
    return _message_response(
        message,
        viewer_id=user.id,
        include_feedback=False,
        media_storage=request.app.state.media_storage,
    )


@router.patch("/{message_id}/favorite", response_model=MessageResponse)
def favorite_message(
    message_id: str,
    payload: FavoriteMessageRequest,
    user: CurrentUser,
    session: SessionDependency,
    request: Request,
) -> MessageResponse:
    message = MessageService(session).set_favorite(
        user_id=user.id,
        message_id=message_id,
        favorite=payload.favorite,
    )
    broker: CoupleEventBroker = request.app.state.realtime_broker
    broker.publish(
        message.couple_id,
        _message_event(message, request.app.state.media_storage),
    )
    return _message_response(
        message,
        viewer_id=user.id,
        include_feedback=False,
        media_storage=request.app.state.media_storage,
    )


@router.delete("/{message_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_message(
    message_id: str,
    user: CurrentUser,
    session: SessionDependency,
    request: Request,
    scope: Literal["me", "everyone"] = Query(default="everyone"),
) -> Response:
    service = MessageService(session)
    if scope == "me":
        service.delete_for_me(user_id=user.id, message_id=message_id)
    else:
        message = service.recall(user_id=user.id, message_id=message_id)
        broker: CoupleEventBroker = request.app.state.realtime_broker
        broker.publish(
            message.couple_id,
            _message_event(message, request.app.state.media_storage),
        )
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post("/read/batch", response_model=BatchReadResponse)
def mark_messages_read_batch(
    payload: BatchReadRequest,
    user: CurrentUser,
    session: SessionDependency,
    request: Request,
) -> BatchReadResponse:
    couple_id, created = MessageService(session).mark_read_batch(
        user_id=user.id,
        message_ids=payload.message_ids,
    )
    broker: CoupleEventBroker = request.app.state.realtime_broker
    for read_event in created:
        broker.publish(couple_id, _read_event(read_event))
    return BatchReadResponse(marked_message_ids=[event.message_id for event in created])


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


@router.post("/{message_id}/transcribe", response_model=MessageTranscriptResponse)
def transcribe_voice_message(
    message_id: str,
    user: CurrentUser,
    session: SessionDependency,
    request: Request,
) -> MessageTranscriptResponse:
    monitoring = MonitoringService(
        session,
        request.app.state.ai_harness,
        clock=getattr(request.app.state, "monitoring_clock", None),
    )
    transcript = MessageService(session).transcribe_voice_message(
        user_id=user.id,
        message_id=message_id,
        audio_storage=getattr(request.app.state, "private_audio_storage", None),
        speech_provider=getattr(request.app.state, "speech_to_text_provider", None),
        on_transcript_persisted=lambda mid, text: monitoring.on_multimodal_metadata_persisted(
            mid, text=text, source="transcript"
        ),
    )
    return MessageTranscriptResponse(
        message_id=message_id,
        transcript=transcript,
    )
