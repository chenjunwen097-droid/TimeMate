from datetime import UTC, datetime

from fastapi import APIRouter, Request, Response, status

from app.auth.dependencies import CurrentUser, SessionDependency
from app.models import PartnerCommunicationStatus
from app.partner_status.schemas import (
    PartnerStatusCollectionResponse,
    PartnerStatusResponse,
    SetPartnerStatusRequest,
)
from app.partner_status.service import PartnerStatusService

router = APIRouter(prefix="/partner-status", tags=["partner-status"])


def _response(status: PartnerCommunicationStatus) -> PartnerStatusResponse:
    return PartnerStatusResponse(
        user_id=status.user_id,
        kind=status.kind,
        created_at=_aware_utc(status.created_at),
        expires_at=_aware_utc(status.expires_at),
    )


def _aware_utc(value: datetime) -> datetime:
    if value.tzinfo is None:
        return value.replace(tzinfo=UTC)
    return value.astimezone(UTC)


@router.get("", response_model=PartnerStatusCollectionResponse)
def get_partner_statuses(
    user: CurrentUser,
    session: SessionDependency,
    request: Request,
) -> PartnerStatusCollectionResponse:
    mine, partner = PartnerStatusService(
        session,
        request.app.state.partner_status_clock,
    ).get_pair(user_id=user.id)
    return PartnerStatusCollectionResponse(
        mine=None if mine is None else _response(mine),
        partner=None if partner is None else _response(partner),
    )


@router.put("", response_model=PartnerStatusResponse)
def set_partner_status(
    payload: SetPartnerStatusRequest,
    user: CurrentUser,
    session: SessionDependency,
    request: Request,
) -> PartnerStatusResponse:
    status = PartnerStatusService(
        session,
        request.app.state.partner_status_clock,
    ).set_status(user_id=user.id, payload=payload)
    return _response(status)


@router.delete("", status_code=status.HTTP_204_NO_CONTENT)
def clear_partner_status(
    user: CurrentUser,
    session: SessionDependency,
    request: Request,
) -> Response:
    PartnerStatusService(
        session,
        request.app.state.partner_status_clock,
    ).clear(user_id=user.id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)
