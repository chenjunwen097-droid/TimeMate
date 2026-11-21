from sqlalchemy import select
from sqlalchemy.orm import Session

from app.errors import APIError
from app.models import CoupleMember, Message
from app.providers.text_analysis import (
    ResponseDraftCheck,
    ResponseGuidanceProvider,
    ResponseGuidanceResult,
)


class ResponseGuidanceService:
    def __init__(self, session: Session, provider: ResponseGuidanceProvider) -> None:
        self.session = session
        self.provider = provider

    def generate(
        self,
        *,
        user_id: str,
        message_id: str,
    ) -> tuple[Message, ResponseGuidanceResult]:
        message = self._received_message(user_id, message_id)
        received_text = message.content.strip() or f"[对方发来了一条{message.message_type}消息]"
        try:
            return message, ResponseGuidanceResult.model_validate(
                self.provider.build_response_guidance(received_text)
            )
        except Exception as exception:
            raise APIError(
                502,
                "guidance_failed",
                "Response guidance could not be generated",
            ) from exception

    def check(
        self,
        *,
        user_id: str,
        message_id: str,
        draft: str,
    ) -> ResponseDraftCheck:
        self._received_message(user_id, message_id)
        try:
            return ResponseDraftCheck.model_validate(self.provider.check_response_draft(draft))
        except Exception as exception:
            raise APIError(
                502,
                "guidance_failed",
                "Response draft could not be checked",
            ) from exception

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
                "response_guidance_requires_received_message",
                "Response guidance requires a received partner message",
            )
        return message
