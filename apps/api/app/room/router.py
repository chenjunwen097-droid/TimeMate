from __future__ import annotations

import asyncio
from contextlib import suppress
from typing import Any
from uuid import uuid4

from fastapi import APIRouter, Request, Response, WebSocket, WebSocketDisconnect, status

from app.auth.dependencies import CurrentUser, SessionDependency
from app.errors import APIError
from app.media.schemas import MediaUploadResponse
from app.models import CoupleMember, User
from app.realtime.auth import (
    authenticate_websocket_with_claims,
    websocket_still_authorized,
)
from app.realtime.broker import CoupleEventBroker, RoomPresenceTracker
from app.room.schemas import (
    CreateDarkroomPrintRequest,
    DarkroomPrintResponse,
    DarkroomUploadRequest,
    LampTapResponse,
    RoomPreferencesResponse,
    RoomStateResponse,
    UpdateAtmosphereRequest,
    UpdateRoomPreferencesRequest,
)
from app.room.service import RoomService

router = APIRouter(prefix="/room", tags=["room"])

_MAX_PRINT_BYTES = 15 * 1024 * 1024
_IMAGE_TYPES = {
    "image/jpeg": ".jpg",
    "image/png": ".png",
    "image/webp": ".webp",
    "image/heic": ".heic",
}


def _service(session, request: Request) -> RoomService:
    return RoomService(
        session,
        clock=request.app.state.room_clock,
        media_storage=request.app.state.media_storage,
        broker=request.app.state.realtime_broker,
        presence=request.app.state.room_presence,
    )


@router.get("/state", response_model=RoomStateResponse)
def get_room_state(
    user: CurrentUser,
    session: SessionDependency,
    request: Request,
) -> RoomStateResponse:
    return _service(session, request).get_state(user)


@router.patch("/atmosphere", response_model=RoomStateResponse)
def update_room_atmosphere(
    payload: UpdateAtmosphereRequest,
    user: CurrentUser,
    session: SessionDependency,
    request: Request,
) -> RoomStateResponse:
    return _service(session, request).update_atmosphere(user, payload.atmosphere)


@router.post("/lamp-tap", response_model=LampTapResponse)
def tap_room_lamp(
    user: CurrentUser,
    session: SessionDependency,
    request: Request,
) -> LampTapResponse:
    return _service(session, request).tap_lamp(user)


@router.patch("/preferences", response_model=RoomPreferencesResponse)
def update_room_preferences(
    payload: UpdateRoomPreferencesRequest,
    user: CurrentUser,
    session: SessionDependency,
    request: Request,
) -> RoomPreferencesResponse:
    return _service(session, request).update_preferences(
        user,
        room_copresence_enabled=payload.room_copresence_enabled,
    )


@router.post("/darkroom/upload", response_model=MediaUploadResponse)
def create_darkroom_upload(
    payload: DarkroomUploadRequest,
    user: CurrentUser,
    session: SessionDependency,
    request: Request,
) -> MediaUploadResponse:
    membership = session.get(CoupleMember, user.id)
    if membership is None:
        raise APIError(403, "not_couple_member", "需要绑定伴侣后才能向暗房胶片导入照片")
    if payload.size_bytes > _MAX_PRINT_BYTES:
        raise APIError(413, "media_too_large", "照片超过 15 MB 上限")
    normalized_type = payload.content_type.split(";")[0].strip().lower()
    extension = _IMAGE_TYPES.get(normalized_type)
    if extension is None:
        raise APIError(422, "unsupported_media_type", "仅支持 jpeg、png、webp 或 heic 图片")
    object_key = f"room-prints/{membership.couple_id}/{uuid4()}{extension}"
    target = request.app.state.media_storage.create_upload_target(
        object_key=object_key,
        content_type=normalized_type,
        size_bytes=payload.size_bytes,
    )
    return MediaUploadResponse(
        object_key=object_key,
        upload_url=target.url,
        method=target.method,
        headers=target.headers,
    )


@router.post(
    "/darkroom/prints",
    response_model=DarkroomPrintResponse,
    status_code=status.HTTP_201_CREATED,
)
def create_darkroom_print(
    payload: CreateDarkroomPrintRequest,
    user: CurrentUser,
    session: SessionDependency,
    request: Request,
) -> DarkroomPrintResponse:
    return _service(session, request).create_print(user, payload)


@router.delete("/darkroom/prints/{print_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_darkroom_print(
    print_id: str,
    user: CurrentUser,
    session: SessionDependency,
    request: Request,
) -> Response:
    _service(session, request).delete_print(user, print_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


async def _forward_room_events(
    websocket: WebSocket,
    queue: asyncio.Queue[dict[str, Any]],
    copresence_enabled=None,
) -> None:
    while True:
        event = await queue.get()
        event_type = event.get("type", "")
        if not (isinstance(event_type, str) and event_type.startswith("room.")):
            continue
        if event_type == "room.copresence" and copresence_enabled is not None:
            if not copresence_enabled():
                continue
        await websocket.send_json(event)


@router.websocket("/live/{couple_id}")
async def live_room(websocket: WebSocket, couple_id: str) -> None:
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
        copresence_enabled = bool(user.room_copresence_enabled) if user is not None else False

    if user is None:
        await websocket.accept(subprotocol=accepted_protocol)
        await websocket.close(code=4401)
        return
    if membership is None or membership.couple_id != couple_id:
        await websocket.accept(subprotocol=accepted_protocol)
        await websocket.close(code=4403)
        return

    broker: CoupleEventBroker = websocket.app.state.realtime_broker
    presence: RoomPresenceTracker = websocket.app.state.room_presence
    since_seq_raw = websocket.query_params.get("since_seq")
    since_seq = int(since_seq_raw) if since_seq_raw and since_seq_raw.isdigit() else None
    # Subscribe before accept: no lost-event window.
    token, queue = broker.subscribe(couple_id, asyncio.get_running_loop(), since_seq=since_seq)
    await websocket.accept(subprotocol=accepted_protocol)

    def _copresence_enabled() -> bool:
        with session_factory() as session:
            fresh = session.get(User, user.id)
            return bool(fresh and fresh.room_copresence_enabled)

    sender = asyncio.create_task(
        _forward_room_events(websocket, queue, copresence_enabled=_copresence_enabled)
    )

    registered_presence = False
    if copresence_enabled:
        both_in_room = presence.enter(couple_id, user.id)
        registered_presence = True
        broker.publish(
            couple_id,
            {
                "type": "room.copresence",
                "data": {"partner_in_room": both_in_room},
            },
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
        broker.unsubscribe(couple_id, token)
        if registered_presence:
            both_still = presence.leave(couple_id, user.id)
            broker.publish(
                couple_id,
                {
                    "type": "room.copresence",
                    "data": {"partner_in_room": both_still},
                },
            )
