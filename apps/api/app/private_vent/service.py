from datetime import UTC, datetime, timedelta
from uuid import uuid4

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.errors import APIError
from app.models import PrivateVentAudioAttempt, PrivateVentSession
from app.providers.text_analysis import TextAnalysisProvider, TextAnalysisResult

PRIVATE_VENT_LIFETIME = timedelta(days=30)


class PrivateVentService:
    def __init__(
        self,
        session: Session,
        provider: TextAnalysisProvider,
    ) -> None:
        self.session = session
        self.provider = provider

    def create(self, *, user_id: str, text: str) -> PrivateVentSession:
        result = self.build_result(text)
        return self.persist(
            user_id=user_id,
            source_text=text,
            result=result,
            input_mode="text",
            transcript=None,
        )

    def build_result(self, text: str) -> TextAnalysisResult:
        try:
            raw_result = self.provider.analyze(text)
            result = TextAnalysisResult.model_validate(raw_result)
            result = TextAnalysisResult.model_validate(
                result.model_copy(
                    update={"drafts": result.drafts.model_copy(update={"original": text})}
                )
            )
        except Exception as exception:
            raise APIError(
                502,
                "analysis_failed",
                "Private reflection could not be generated",
            ) from exception
        return result

    def persist(
        self,
        *,
        user_id: str,
        source_text: str,
        result: TextAnalysisResult,
        input_mode: str,
        transcript: str | None,
        commit: bool = True,
    ) -> PrivateVentSession:
        now = datetime.now(UTC)
        reflection = PrivateVentSession(
            id=str(uuid4()),
            user_id=user_id,
            source_text=source_text,
            input_mode=input_mode,
            transcript=transcript,
            surface_emotion=result.analysis.surface_emotion,
            triggering_event=result.analysis.triggering_event,
            possible_need=result.analysis.possible_need,
            desired_response=result.analysis.desired_response,
            draft_emotion_only=result.drafts.emotion_only,
            draft_need_minimal=result.drafts.need_minimal,
            draft_original=result.drafts.original,
            created_at=now,
            expires_at=now + PRIVATE_VENT_LIFETIME,
        )
        self.session.add(reflection)
        if commit:
            self.session.commit()
        else:
            self.session.flush()
        return reflection

    def get(self, *, user_id: str, reflection_id: str) -> PrivateVentSession:
        reflection = self.session.scalar(
            select(PrivateVentSession).where(
                PrivateVentSession.id == reflection_id,
                PrivateVentSession.user_id == user_id,
                PrivateVentSession.expires_at > datetime.now(UTC),
            )
        )
        if reflection is None:
            raise self._not_found()
        return reflection

    def delete(self, *, user_id: str, reflection_id: str, storage=None) -> None:
        reflection = self.get(user_id=user_id, reflection_id=reflection_id)
        attempts = self.session.scalars(
            select(PrivateVentAudioAttempt).where(
                PrivateVentAudioAttempt.reflection_id == reflection.id,
                PrivateVentAudioAttempt.user_id == user_id,
            )
        ).all()
        # I2: remove the audio objects first. If storage fails, keep every
        # row (attempt transcript included) so the user can retry instead
        # of orphaning an object nobody can find again.
        if storage is not None:
            for attempt in attempts:
                try:
                    storage.delete(attempt.object_key)
                except Exception as exception:
                    raise APIError(
                        502,
                        "private_vent_delete_failed",
                        "Private reflection could not be fully deleted; please retry",
                    ) from exception
        for attempt in attempts:
            self.session.delete(attempt)
        self.session.delete(reflection)
        self.session.commit()

    @staticmethod
    def _not_found() -> APIError:
        return APIError(404, "private_vent_not_found", "Private reflection not found")
