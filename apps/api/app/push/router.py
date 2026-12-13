from fastapi import APIRouter, Request, Response, status

from app.auth.dependencies import CurrentUser, SessionDependency
from app.push.schemas import PushDeviceResponse, RegisterPushDeviceRequest
from app.push.service import PushService

router = APIRouter(prefix="/push", tags=["push"])


@router.post(
    "/devices",
    response_model=PushDeviceResponse,
    status_code=status.HTTP_201_CREATED,
)
def register_push_device(
    payload: RegisterPushDeviceRequest,
    user: CurrentUser,
    session: SessionDependency,
    request: Request,
) -> PushDeviceResponse:
    device = PushService(session, request.app.state.push_sender).register_device(
        user_id=user.id,
        registration_id=payload.registration_id,
        platform=payload.platform,
    )
    return PushDeviceResponse(
        id=device.id,
        registration_id=device.registration_id,
        platform=device.platform,
        enabled=device.enabled,
        created_at=device.created_at,
        updated_at=device.updated_at,
    )


@router.delete("/devices/{registration_id}", status_code=status.HTTP_204_NO_CONTENT)
def unregister_push_device(
    registration_id: str,
    user: CurrentUser,
    session: SessionDependency,
    request: Request,
) -> Response:
    PushService(session, request.app.state.push_sender).unregister_device(
        user_id=user.id,
        registration_id=registration_id,
    )
    return Response(status_code=status.HTTP_204_NO_CONTENT)
