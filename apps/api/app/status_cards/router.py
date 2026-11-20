from fastapi import APIRouter, Request, Response, status

from app.auth.dependencies import CurrentUser, SessionDependency
from app.status_cards.schemas import (
    PublishStatusCardRequest,
    StatusCardCollectionResponse,
    StatusCardResponse,
)
from app.status_cards.service import StatusCardService

router = APIRouter(prefix="/status-cards", tags=["status-cards"])


def _with_photo_url(card: StatusCardResponse, request: Request) -> StatusCardResponse:
    if card.photo_object_key is None:
        return card
    return card.model_copy(
        update={
            "photo_url": request.app.state.media_storage.create_download_url(
                object_key=card.photo_object_key
            )
        }
    )


@router.get("", response_model=StatusCardCollectionResponse)
def get_status_cards(
    user: CurrentUser,
    session: SessionDependency,
    request: Request,
) -> StatusCardCollectionResponse:
    mine, partner, memories = StatusCardService(
        session,
        request.app.state.status_card_clock,
    ).get_pair(user_id=user.id)
    return StatusCardCollectionResponse(
        mine=None if mine is None else _with_photo_url(mine, request),
        partner=None if partner is None else _with_photo_url(partner, request),
        memories=[_with_photo_url(card, request) for card in memories],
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
    published = StatusCardService(
        session,
        request.app.state.status_card_clock,
    ).publish(user_id=user.id, payload=payload)
    return _with_photo_url(published, request)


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
