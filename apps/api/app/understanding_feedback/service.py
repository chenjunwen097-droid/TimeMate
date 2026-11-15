from sqlalchemy import select
from sqlalchemy.orm import Session

from app.errors import APIError
from app.models import CoupleMember, Message, UnderstandingFeedback
from app.understanding_feedback.schemas import UnderstandingFeedbackState


class UnderstandingFeedbackService:
    def __init__(self, session: Session) -> None:
        self.session = session

    def set_state(
        self,
        *,
        user_id: str,
        message_id: str,
        state: UnderstandingFeedbackState,
    ) -> UnderstandingFeedback:
        message = self._received_message(user_id, message_id)
        feedback = self.session.get(
            UnderstandingFeedback,
            (message.id, user_id),
        )
        if feedback is None:
            feedback = UnderstandingFeedback(
                message_id=message.id,
                receiver_id=user_id,
                state=state,
            )
            self.session.add(feedback)
        else:
            feedback.state = state
        self.session.commit()
        return feedback

    def withdraw(self, *, user_id: str, message_id: str) -> None:
        message = self._received_message(user_id, message_id)
        feedback = self.session.get(
            UnderstandingFeedback,
            (message.id, user_id),
        )
        if feedback is not None:
            self.session.delete(feedback)
            self.session.commit()

    def _received_message(self, user_id: str, message_id: str) -> Message:
        membership = self.session.get(CoupleMember, user_id)
        message = (
            None
            if membership is None
            else self.session.scalar(
                select(Message).where(
                    Message.id == message_id,
                    Message.couple_id == membership.couple_id,
                )
            )
        )
        if message is None:
            raise APIError(404, "message_not_found", "Message not found")
        if message.sender_id == user_id:
            raise APIError(
                422,
                "feedback_requires_received_message",
                "Understanding Feedback requires a received partner message",
            )
        return message
