from __future__ import annotations

from datetime import UTC, datetime
from typing import TYPE_CHECKING, Literal, Self

from pydantic import BaseModel

if TYPE_CHECKING:
    from app.models.understanding_feedback import UnderstandingFeedback

UnderstandingFeedbackState = Literal[
    "understood",
    "need_clarification",
    "need_more_time",
]


class SetUnderstandingFeedbackRequest(BaseModel):
    state: UnderstandingFeedbackState


class UnderstandingFeedbackResponse(BaseModel):
    message_id: str
    receiver_id: str
    state: UnderstandingFeedbackState
    updated_at: datetime

    @classmethod
    def from_record(cls, feedback: UnderstandingFeedback) -> Self:
        updated_at = feedback.updated_at
        if updated_at.tzinfo is None:
            updated_at = updated_at.replace(tzinfo=UTC)
        else:
            updated_at = updated_at.astimezone(UTC)
        return cls(
            message_id=feedback.message_id,
            receiver_id=feedback.receiver_id,
            state=feedback.state,
            updated_at=updated_at,
        )
