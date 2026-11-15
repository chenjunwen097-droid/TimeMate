from fastapi import APIRouter, Response, status

from app.auth.dependencies import CurrentUser, SessionDependency
from app.understanding_feedback.schemas import (
    SetUnderstandingFeedbackRequest,
    UnderstandingFeedbackResponse,
)
from app.understanding_feedback.service import UnderstandingFeedbackService

router = APIRouter(prefix="/messages", tags=["understanding-feedback"])


@router.put(
    "/{message_id}/understanding-feedback",
    response_model=UnderstandingFeedbackResponse,
)
def set_understanding_feedback(
    message_id: str,
    payload: SetUnderstandingFeedbackRequest,
    user: CurrentUser,
    session: SessionDependency,
) -> UnderstandingFeedbackResponse:
    feedback = UnderstandingFeedbackService(session).set_state(
        user_id=user.id,
        message_id=message_id,
        state=payload.state,
    )
    return UnderstandingFeedbackResponse.from_record(feedback)


@router.delete(
    "/{message_id}/understanding-feedback",
    status_code=status.HTTP_204_NO_CONTENT,
)
def withdraw_understanding_feedback(
    message_id: str,
    user: CurrentUser,
    session: SessionDependency,
) -> Response:
    UnderstandingFeedbackService(session).withdraw(
        user_id=user.id,
        message_id=message_id,
    )
    return Response(status_code=status.HTTP_204_NO_CONTENT)
