from collections.abc import Callable
from typing import Any

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.errors import APIError
from app.messages.service import MessageService
from app.models import CoupleMember, Message
from app.providers.text_analysis import (
    ResponseDraftCheck,
    ResponseGuidanceProvider,
    ResponseGuidanceResult,
)


class ResponseGuidanceService:
    def __init__(
        self,
        session: Session,
        provider: ResponseGuidanceProvider,
        *,
        audio_storage: Any = None,
        speech_provider: Any = None,
        on_transcript_persisted: Callable[[str, str], None] | None = None,
    ) -> None:
        self.session = session
        self.provider = provider
        self.audio_storage = audio_storage
        self.speech_provider = speech_provider
        self.on_transcript_persisted = on_transcript_persisted

    def generate(
        self,
        *,
        user_id: str,
        message_id: str,
    ) -> tuple[Message, ResponseGuidanceResult]:
        message = self._received_message(user_id, message_id)
        if message.capsule_sealed_for(user_id):
            raise APIError(
                409,
                "capsule_sealed",
                "Unseal the capsule before asking for response guidance",
            )
        received_text = message.content.strip()
        if not received_text and message.message_type == "voice":
            try:
                transcript = MessageService(self.session).transcribe_voice_message(
                    user_id=user_id,
                    message_id=message_id,
                    audio_storage=self.audio_storage,
                    speech_provider=self.speech_provider,
                    on_transcript_persisted=self.on_transcript_persisted,
                )
                if transcript:
                    received_text = f"[伴侣发来了一条语音消息，转写内容：{transcript}]"
            except Exception:
                received_text = ""
        if not received_text:
            received_text = f"[对方发来了一条{message.message_type}消息]"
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
