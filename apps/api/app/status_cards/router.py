from fastapi import APIRouter, Request, Response, status

from app.auth.dependencies import CurrentUser, SessionDependency
from app.status_cards.schemas import (
    PublishStatusCardRequest,
    StatusCardCollectionResponse,
    StatusCardResponse,
)
from app.status_cards.service import StatusCardService

router = APIRouter(prefix="/status-cards", tags=["status-cards"])


@router.get("", response_model=StatusCardCollectionResponse)
def get_status_cards(
    user: CurrentUser,
    session: SessionDependency,
    request: Request,
) -> StatusCardCollectionResponse:
    mine, partner, memories = StatusCardService(
        session,
        request.app.state.status_card_clock,
        media_storage=request.app.state.media_storage,
    ).get_pair(user_id=user.id)
    return StatusCardCollectionResponse(
        mine=mine,
        partner=partner,
        memories=memories,
    )


@router.post(
    "",
    response_model=StatusCardResponse,
    status_code=status.HTTP_201_CREATED,
)
def publish_status_card(
    payload: PublishStatusCardRequest,
    user: CurrentUser,
    session: SessionDependency,
    request: Request,
) -> StatusCardResponse:
    return StatusCardService(
        session,
        request.app.state.status_card_clock,
        media_storage=request.app.state.media_storage,
    ).publish(user_id=user.id, payload=payload)


@router.delete(
    "/active",
    status_code=status.HTTP_204_NO_CONTENT,
)
def cancel_active_status_card(
    user: CurrentUser,
    session: SessionDependency,
    request: Request,
) -> Response:
    StatusCardService(
        session,
        request.app.state.status_card_clock,
        media_storage=request.app.state.media_storage,
    ).cancel_active(user_id=user.id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.delete(
    "/memories/{card_id}",
    status_code=status.HTTP_204_NO_CONTENT,
)
def remove_status_card_memory(
    card_id: str,
    user: CurrentUser,
    session: SessionDependency,
    request: Request,
) -> Response:
    StatusCardService(
        session,
        request.app.state.status_card_clock,
    ).remove_memory(user_id=user.id, card_id=card_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)
