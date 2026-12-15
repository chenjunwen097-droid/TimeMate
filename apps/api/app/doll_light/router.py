from datetime import UTC, datetime

from fastapi import APIRouter, BackgroundTasks, Request, status

from app.auth.dependencies import CurrentUser, SessionDependency
from app.doll_light.schemas import (
    DollMissEventResponse,
    DollMissPendingResponse,
    MyDollLightResponse,
    PartnerDollLightResponse,
    UpdateDollBindingRequest,
    UpdateDollLightBrightnessRequest,
    UpdateDollLightDndRequest,
    UpdateDollLightStateRequest,
)
from app.doll_light.service import DollLightService
from app.push.service import notify_partner_in_background

router = APIRouter(prefix="/doll-light", tags=["doll-light"])


def _push_partner(
    request: Request,
    background_tasks: BackgroundTasks,
    *,
    user_id: str,
    kind: str,
    state: str | None = None,
) -> None:
    broker = getattr(request.app.state, "realtime_broker", None)
    background_tasks.add_task(
        notify_partner_in_background,
        request.app.state.session_factory,
        request.app.state.push_sender,
        sender_user_id=user_id,
        kind=kind,
        state=state,
        is_online=None if broker is None else broker.has_user,
    )


def _service(request: Request, session: SessionDependency) -> DollLightService:
    clock = getattr(request.app.state, "doll_light_clock", None)
    # State/miss changes ride the existing messages /live channel via the
    # shared couple broker; no second WebSocket connection.
    broker = getattr(request.app.state, "realtime_broker", None)
    mqtt_bridge = getattr(request.app.state, "doll_mqtt_bridge", None)
    return DollLightService(
        session,
        clock or (lambda: datetime.now(UTC)),
        publish=None if broker is None else broker.publish,
        mqtt_bridge=mqtt_bridge,
    )


@router.get("/me", response_model=MyDollLightResponse)
def get_my_doll_light(
    user: CurrentUser,
    session: SessionDependency,
    request: Request,
) -> MyDollLightResponse:
    return _service(request, session).get_me(user_id=user.id)


@router.put("/me/state", response_model=MyDollLightResponse)
def update_my_doll_light_state(
    payload: UpdateDollLightStateRequest,
    user: CurrentUser,
    session: SessionDependency,
    request: Request,
    background_tasks: BackgroundTasks,
) -> MyDollLightResponse:
    service = _service(request, session)
    response = service.update_state(user_id=user.id, state=payload.state)
    if service.last_state_changed:
        _push_partner(
            request, background_tasks, user_id=user.id, kind="doll_state", state=payload.state
        )
    return response


@router.post("/me/heartbeat", response_model=MyDollLightResponse)
def heartbeat_my_doll_light(
    user: CurrentUser,
    session: SessionDependency,
    request: Request,
) -> MyDollLightResponse:
    return _service(request, session).heartbeat(user_id=user.id)


@router.put("/me/dnd", response_model=MyDollLightResponse)
def update_my_doll_light_dnd(
    payload: UpdateDollLightDndRequest,
    user: CurrentUser,
    session: SessionDependency,
    request: Request,
) -> MyDollLightResponse:
    return _service(request, session).update_dnd(
        user_id=user.id,
        dnd_enabled=payload.dnd_enabled,
    )


@router.put("/me/brightness", response_model=MyDollLightResponse)
def update_my_doll_light_brightness(
    payload: UpdateDollLightBrightnessRequest,
    user: CurrentUser,
    session: SessionDependency,
    request: Request,
) -> MyDollLightResponse:
    return _service(request, session).update_brightness(
        user_id=user.id,
        brightness_percent=payload.brightness_percent,
    )


@router.put("/me/binding", response_model=MyDollLightResponse)
def update_my_doll_binding(
    payload: UpdateDollBindingRequest,
    user: CurrentUser,
    session: SessionDependency,
    request: Request,
) -> MyDollLightResponse:
    return _service(request, session).update_binding(user_id=user.id, payload=payload)


@router.get("/partner", response_model=PartnerDollLightResponse)
def get_partner_doll_light(
    user: CurrentUser,
    session: SessionDependency,
    request: Request,
) -> PartnerDollLightResponse:
    return _service(request, session).get_partner(user_id=user.id)


@router.post(
    "/miss",
    response_model=DollMissEventResponse,
    status_code=status.HTTP_201_CREATED,
)
def send_doll_miss(
    user: CurrentUser,
    session: SessionDependency,
    request: Request,
    background_tasks: BackgroundTasks,
) -> DollMissEventResponse:
    response = _service(request, session).send_miss(user_id=user.id)
    # Stored miss = recipient in 守夜： no push, it surfaces when dnd ends.
    if response.status == "live":
        _push_partner(request, background_tasks, user_id=user.id, kind="miss")
    return response


@router.get("/miss/pending", response_model=DollMissPendingResponse)
def pending_doll_miss(
    user: CurrentUser,
    session: SessionDependency,
    request: Request,
) -> DollMissPendingResponse:
    return _service(request, session).pending_miss(user_id=user.id)


@router.post("/miss/{miss_id}/ack", response_model=DollMissEventResponse)
def ack_doll_miss(
    miss_id: str,
    user: CurrentUser,
    session: SessionDependency,
    request: Request,
) -> DollMissEventResponse:
    return _service(request, session).ack_miss(user_id=user.id, miss_id=miss_id)
