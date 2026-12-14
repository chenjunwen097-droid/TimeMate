from datetime import UTC, datetime, timedelta
from uuid import uuid4

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.errors import APIError
from app.models import PrivateVentAudioAttempt
from app.providers.speech_to_text import SpeechToTextProvider, TranscriptResult
from app.storage.private_audio import PresignedUpload, PrivateAudioStorage

ALLOWED_AUDIO_TYPES = {
    "audio/aac": "aac",
    "audio/m4a": "m4a",
    "audio/mp4": "m4a",
    "audio/mpeg": "mp3",
    "audio/wav": "wav",
    "audio/webm": "webm",
    "audio/x-wav": "wav",
}
UPLOAD_LIFETIME = timedelta(minutes=10)


class SpeechToTextService:
    def __init__(
        self,
        session: Session,
        storage: PrivateAudioStorage,
        provider: SpeechToTextProvider,
    ) -> None:
        self.session = session
        self.storage = storage
        self.provider = provider

    def create_upload_target(
        self,
        *,
        user_id: str,
        content_type: str,
        size_bytes: int,
    ) -> tuple[PrivateVentAudioAttempt, PresignedUpload]:
        attempt_id = str(uuid4())
        extension = ALLOWED_AUDIO_TYPES[content_type]
        object_key = f"speech-to-text/{user_id}/{attempt_id}.{extension}"
        now = datetime.now(UTC)
        target = PresignedUpload.model_validate(
            self.storage.create_upload_target(
                object_key=object_key,
                content_type=content_type,
                size_bytes=size_bytes,
                expires_at=now + UPLOAD_LIFETIME,
            )
        )
        attempt = PrivateVentAudioAttempt(
            id=attempt_id,
            user_id=user_id,
            object_key=object_key,
            content_type=content_type,
            size_bytes=size_bytes,
            state="initiated",
            upload_expires_at=now + UPLOAD_LIFETIME,
            created_at=now,
        )
        self.session.add(attempt)
        self.session.commit()
        return attempt, target

    def transcribe(
        self,
        *,
        user_id: str,
        attempt_id: str,
        include_vocal_emotion: bool = True,
    ) -> TranscriptResult:
        attempt = self.session.scalar(
            select(PrivateVentAudioAttempt).where(
                PrivateVentAudioAttempt.id == attempt_id,
                PrivateVentAudioAttempt.user_id == user_id,
            )
        )
        if attempt is None:
            raise APIError(404, "speech_audio_not_found", "Audio attempt not found")
        if attempt.state == "succeeded" and attempt.transcript is not None:
            return TranscriptResult(text=attempt.transcript, vocal_emotion=None)
        if not self.storage.object_exists(attempt.object_key):
            raise APIError(409, "audio_not_uploaded", "Audio upload was not found")

        try:
            result = TranscriptResult.model_validate(
                self.provider.transcribe(
                    self.storage.download(attempt.object_key),
                    attempt.content_type,
                )
            )
        except Exception as exception:
            raise APIError(
                502,
                "transcription_failed",
                "Audio could not be transcribed",
            ) from exception

        try:
            self.storage.delete(attempt.object_key)
        except Exception as exception:
            raise APIError(
                502,
                "audio_cleanup_failed",
                "Audio could not be removed",
            ) from exception

        attempt.transcript = result.text
        attempt.state = "succeeded"
        attempt.source_deleted_at = datetime.now(UTC)
        attempt.attempt_count += 1
        self.session.commit()
        effective_emotion = result.vocal_emotion if include_vocal_emotion else None
        return TranscriptResult(text=result.text, vocal_emotion=effective_emotion)
