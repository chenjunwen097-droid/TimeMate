from datetime import UTC, datetime

from fastapi import APIRouter, Request

from app.auth.dependencies import CurrentUser, SessionDependency
from app.doll_light.schemas import (
    MyDollLightResponse,
    PartnerDollLightResponse,
    UpdateDollBindingRequest,
    UpdateDollLightBrightnessRequest,
    UpdateDollLightDndRequest,
    UpdateDollLightStateRequest,
)
from app.doll_light.service import DollLightService

router = APIRouter(prefix="/doll-light", tags=["doll-light"])


def _service(request: Request, session: SessionDependency) -> DollLightService:
    clock = getattr(request.app.state, "doll_light_clock", None)
    return DollLightService(session, clock or (lambda: datetime.now(UTC)))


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
) -> MyDollLightResponse:
    return _service(request, session).update_state(user_id=user.id, state=payload.state)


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
