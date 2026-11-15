from fastapi import APIRouter, Request, Response, status

from app.auth.dependencies import CurrentUser, SessionDependency
from app.models import PrivateVentSession
from app.private_vent.schemas import CreatePrivateVentRequest, PrivateVentResponse
from app.private_vent.service import PrivateVentService
from app.providers.text_analysis import (
    ExpressionDrafts,
    ReflectionAnalysis,
    TextAnalysisProvider,
)

router = APIRouter(prefix="/private-vents", tags=["private-vent"])


def _response(reflection: PrivateVentSession) -> PrivateVentResponse:
    return PrivateVentResponse(
        id=reflection.id,
        source_text=reflection.source_text,
        analysis=ReflectionAnalysis(
            surface_emotion=reflection.surface_emotion,
            triggering_event=reflection.triggering_event,
            possible_need=reflection.possible_need,
            desired_response=reflection.desired_response,
        ),
        drafts=ExpressionDrafts(
            emotion_only=reflection.draft_emotion_only,
            need_minimal=reflection.draft_need_minimal,
            original=reflection.draft_original,
        ),
        created_at=reflection.created_at,
        expires_at=reflection.expires_at,
    )


@router.post("", response_model=PrivateVentResponse, status_code=status.HTTP_201_CREATED)
def create_private_vent(
    payload: CreatePrivateVentRequest,
    user: CurrentUser,
    session: SessionDependency,
    request: Request,
) -> PrivateVentResponse:
    provider: TextAnalysisProvider = request.app.state.private_vent_provider
    reflection = PrivateVentService(session, provider).create(
        user_id=user.id,
        text=payload.text,
    )
    return _response(reflection)


@router.get("/{reflection_id}", response_model=PrivateVentResponse)
def private_vent_detail(
    reflection_id: str,
    user: CurrentUser,
    session: SessionDependency,
    request: Request,
) -> PrivateVentResponse:
    provider: TextAnalysisProvider = request.app.state.private_vent_provider
    reflection = PrivateVentService(session, provider).get(
        user_id=user.id,
        reflection_id=reflection_id,
    )
    return _response(reflection)


@router.delete("/{reflection_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_private_vent(
    reflection_id: str,
    user: CurrentUser,
    session: SessionDependency,
    request: Request,
) -> Response:
    provider: TextAnalysisProvider = request.app.state.private_vent_provider
    PrivateVentService(session, provider).delete(
        user_id=user.id,
        reflection_id=reflection_id,
    )
    return Response(status_code=status.HTTP_204_NO_CONTENT)
