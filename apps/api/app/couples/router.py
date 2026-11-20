from fastapi import APIRouter, status

from app.auth.dependencies import CurrentUser, SessionDependency, SettingsDependency
from app.couples.schemas import (
    BindCoupleRequest,
    CoupleInvitationResponse,
    CouplePartnerResponse,
    CoupleResponse,
)
from app.couples.service import CoupleService, CurrentCouple

router = APIRouter(prefix="/couples", tags=["couples"])


def _couple_response(current: CurrentCouple) -> CoupleResponse:
    return CoupleResponse(
        id=current.couple.id,
        partner=CouplePartnerResponse(
            id=current.partner.id,
            email=current.partner.email,
            nickname=current.partner.nickname,
            avatar_key=current.partner.avatar_key,
            gender=current.partner.gender,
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
) -> CoupleResponse:
    current = CoupleService(session, settings).redeem(user, payload.code)
    return _couple_response(current)


@router.get("/me", response_model=CoupleResponse)
def current_couple(
    user: CurrentUser,
    session: SessionDependency,
    settings: SettingsDependency,
) -> CoupleResponse:
    current = CoupleService(session, settings).get_current(user.id)
    return _couple_response(current)
