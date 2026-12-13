from fastapi import APIRouter, Request, Response, status

from app.auth.dependencies import CurrentUser, SessionDependency, SettingsDependency
from app.couples.schemas import (
    BindCoupleRequest,
    CoupleInvitationResponse,
    CouplePartnerResponse,
    CoupleResponse,
    MonitoringConsentResponse,
    UpdateMonitoringConsentRequest,
)
from app.couples.service import CoupleService, CurrentCouple
from app.errors import APIError
from app.rate_limit import client_ip, rate_limited_error
from app.storage.object_keys import is_avatar_key

router = APIRouter(prefix="/couples", tags=["couples"])


def _couple_response(current: CurrentCouple, media_storage=None) -> CoupleResponse:
    avatar_url = (
        media_storage.create_download_url(object_key=current.partner.avatar_object_key)
        if is_avatar_key(
            getattr(current.partner, "avatar_object_key", None), current.partner.id
        )
        and media_storage is not None
        else None
    )
    return CoupleResponse(
        id=current.couple.id,
        partner=CouplePartnerResponse(
            id=current.partner.id,
            nickname=current.partner.nickname,
            avatar_key=current.partner.avatar_key,
            avatar_url=avatar_url,
        ),
        created_at=current.couple.created_at,
    )


@router.post(
    "/invitations",
    response_model=CoupleInvitationResponse,
    status_code=status.HTTP_201_CREATED,
)
def create_invitation(
    user: CurrentUser,
    session: SessionDependency,
    settings: SettingsDependency,
) -> CoupleInvitationResponse:
    created = CoupleService(session, settings).create_invitation(user)
    return CoupleInvitationResponse(
        id=created.invitation.id,
        code=created.code,
        expires_at=created.invitation.expires_at,
        created_at=created.invitation.created_at,
    )


@router.get("/invitations/active", response_model=CoupleInvitationResponse)
def active_invitation(
    user: CurrentUser,
    session: SessionDependency,
    settings: SettingsDependency,
) -> CoupleInvitationResponse:
    active = CoupleService(session, settings).get_active_invitation(user)
    return CoupleInvitationResponse(
        id=active.invitation.id,
        code=active.code,
        expires_at=active.invitation.expires_at,
        created_at=active.invitation.created_at,
    )


@router.post(
    "/bind",
    response_model=CoupleResponse,
    status_code=status.HTTP_201_CREATED,
)
def bind_couple(
    payload: BindCoupleRequest,
    user: CurrentUser,
    session: SessionDependency,
    settings: SettingsDependency,
    request: Request,
) -> CoupleResponse:
    limiter = request.app.state.rate_limiter
    failure_keys = [
        f"ratelimit:invite-fail:user:{user.id}",
        f"ratelimit:invite-fail:ip:{client_ip(request)}",
    ]
    if settings.rate_limit_enabled:
        for key in failure_keys:
            if limiter.peek(key) >= settings.rate_limit_invite_failure_max:
                raise rate_limited_error(
                    limiter.retry_after(
                        key, window_seconds=settings.rate_limit_invite_window_seconds
                    )
                )
    try:
        current = CoupleService(session, settings).redeem(user, payload.code)
    except APIError as error:
        if settings.rate_limit_enabled and error.code in (
            "invitation_not_found",
            "invitation_expired",
            "invitation_reused",
        ):
            for key in failure_keys:
                limiter.hit(
                    key,
                    limit=settings.rate_limit_invite_failure_max,
                    window_seconds=settings.rate_limit_invite_window_seconds,
                )
        raise
    if settings.rate_limit_enabled:
        for key in failure_keys:
            limiter.clear(key)
    return _couple_response(current, request.app.state.media_storage)


@router.get("/me", response_model=CoupleResponse)
def current_couple(
    user: CurrentUser,
    session: SessionDependency,
    settings: SettingsDependency,
    request: Request,
) -> CoupleResponse:
    current = CoupleService(session, settings).get_current(user.id)
    return _couple_response(current, request.app.state.media_storage)


@router.get("/me/monitoring-consent", response_model=MonitoringConsentResponse)
def get_monitoring_consent(
    user: CurrentUser,
    session: SessionDependency,
    settings: SettingsDependency,
) -> MonitoringConsentResponse:
    return CoupleService(session, settings).get_monitoring_consent(user.id)


@router.put("/me/monitoring-consent", response_model=MonitoringConsentResponse)
def update_monitoring_consent(
    payload: UpdateMonitoringConsentRequest,
    user: CurrentUser,
    session: SessionDependency,
    settings: SettingsDependency,
) -> MonitoringConsentResponse:
    return CoupleService(session, settings).set_monitoring_consent(
        user.id,
        enabled=payload.enabled,
    )


@router.delete("/me", status_code=status.HTTP_204_NO_CONTENT)
def unlink_couple(
    user: CurrentUser,
    session: SessionDependency,
    settings: SettingsDependency,
) -> Response:
    CoupleService(session, settings).unlink(user.id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)
