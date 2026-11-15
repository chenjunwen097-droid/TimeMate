from datetime import UTC, datetime, timedelta
from uuid import uuid4

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.errors import APIError
from app.models import PrivateVentAudioAttempt, PrivateVentSession
from app.private_vent.service import PrivateVentService
from app.providers.speech_to_text import SpeechToTextProvider, TranscriptResult
from app.providers.text_analysis import TextAnalysisProvider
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
MAX_AUDIO_BYTES = 20 * 1024 * 1024
UPLOAD_LIFETIME = timedelta(minutes=10)
FAILED_RETRY_LIFETIME = timedelta(hours=1)


class PrivateVentAudioService:
    def __init__(
        self,
        session: Session,
        storage: PrivateAudioStorage,
        speech_to_text: SpeechToTextProvider,
        text_analysis: TextAnalysisProvider,
    ) -> None:
        self.session = session
        self.storage = storage
        self.speech_to_text = speech_to_text
        self.text_analysis = text_analysis

    def create_upload_target(
        self,
        *,
        user_id: str,
        content_type: str,
        size_bytes: int,
    ) -> tuple[PrivateVentAudioAttempt, PresignedUpload]:
        attempt_id = str(uuid4())
        extension = ALLOWED_AUDIO_TYPES[content_type]
        object_key = f"private-vent-audio/{user_id}/{attempt_id}.{extension}"
        now = datetime.now(UTC)
        expires_at = now + UPLOAD_LIFETIME
        target = PresignedUpload.model_validate(
            self.storage.create_upload_target(
                object_key=object_key,
                content_type=content_type,
                size_bytes=size_bytes,
                expires_at=expires_at,
            )
        )
        attempt = PrivateVentAudioAttempt(
            id=attempt_id,
            user_id=user_id,
            object_key=object_key,
            content_type=content_type,
            size_bytes=size_bytes,
            state="initiated",
            upload_expires_at=expires_at,
            created_at=now,
        )
        self.session.add(attempt)
        self.session.commit()
        return attempt, target

    def transcribe(self, *, user_id: str, attempt_id: str) -> PrivateVentSession:
        attempt = self.session.scalar(
            select(PrivateVentAudioAttempt).where(
                PrivateVentAudioAttempt.id == attempt_id,
                PrivateVentAudioAttempt.user_id == user_id,
            )
        )
        if attempt is None:
            raise APIError(404, "private_vent_audio_not_found", "Audio attempt not found")
        if attempt.state == "succeeded" and attempt.reflection_id is not None:
            reflection = self.session.get(PrivateVentSession, attempt.reflection_id)
            if reflection is None:
                raise APIError(404, "private_vent_not_found", "Private reflection not found")
            return reflection

        now = datetime.now(UTC)
        if (
            attempt.state == "failed"
            and attempt.retry_expires_at is not None
            and self._as_utc(attempt.retry_expires_at) <= now
        ):
            self.storage.delete(attempt.object_key)
            attempt.source_deleted_at = now
            attempt.state = "expired"
            self.session.commit()
            raise APIError(410, "audio_retry_expired", "Audio retry window has expired")

        if attempt.transcript is None:
            if not self.storage.object_exists(attempt.object_key):
                raise APIError(409, "audio_not_uploaded", "Audio upload was not found")
            audio = self.storage.download(attempt.object_key)
            try:
                transcript_result = TranscriptResult.model_validate(
                    self.speech_to_text.transcribe(audio, attempt.content_type)
                )
            except Exception as exception:
                self._mark_failed(attempt, now)
                raise APIError(
                    502,
                    "transcription_failed",
                    "Audio could not be transcribed",
                ) from exception
            attempt.transcript = transcript_result.text
            attempt.state = "transcribing"
            attempt.attempt_count += 1
            self.session.commit()

        try:
            result = PrivateVentService(
                self.session,
                self.text_analysis,
            ).build_result(attempt.transcript)
        except Exception as exception:
            self._mark_failed(attempt, now)
            raise APIError(
                502,
                "analysis_failed",
                "Private reflection could not be generated",
            ) from exception

        try:
            self.storage.delete(attempt.object_key)
        except Exception as exception:
            self._mark_failed(attempt, now)
            raise APIError(
                502,
                "audio_cleanup_failed",
                "Private audio could not be removed",
            ) from exception

        attempt.source_deleted_at = now
        reflection = PrivateVentService(
            self.session,
            self.text_analysis,
        ).persist(
            user_id=user_id,
            source_text=attempt.transcript,
            result=result,
            input_mode="audio",
            transcript=attempt.transcript,
            commit=False,
        )
        attempt.state = "succeeded"
        attempt.retry_expires_at = None
        attempt.reflection_id = reflection.id
        self.session.commit()
        return reflection

    def _mark_failed(self, attempt: PrivateVentAudioAttempt, now: datetime) -> None:
        attempt.state = "failed"
        attempt.retry_expires_at = now + FAILED_RETRY_LIFETIME
        self.session.commit()

    @staticmethod
    def _as_utc(value: datetime) -> datetime:
        if value.tzinfo is None:
            return value.replace(tzinfo=UTC)
        return value.astimezone(UTC)
