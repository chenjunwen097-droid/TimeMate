from fastapi import APIRouter, Request, status

from app.auth.dependencies import CurrentUser, SessionDependency
from app.private_vent.schemas import AudioUploadTargetResponse, CreateAudioUploadRequest
from app.speech_to_text.schemas import SpeechTranscriptResponse
from app.speech_to_text.service import SpeechToTextService

router = APIRouter(prefix="/speech-to-text", tags=["speech-to-text"])


@router.post(
    "/uploads",
    response_model=AudioUploadTargetResponse,
    status_code=status.HTTP_201_CREATED,
)
def create_upload_target(
    payload: CreateAudioUploadRequest,
    user: CurrentUser,
    session: SessionDependency,
    request: Request,
) -> AudioUploadTargetResponse:
    attempt, target = SpeechToTextService(
        session,
        request.app.state.private_audio_storage,
        request.app.state.speech_to_text_provider,
    ).create_upload_target(
        user_id=user.id,
        content_type=payload.content_type,
        size_bytes=payload.size_bytes,
    )
    return AudioUploadTargetResponse(
        attempt_id=attempt.id,
        upload_url=target.url,
        method=target.method,
        headers=target.headers,
        expires_at=attempt.upload_expires_at,
    )


@router.post(
    "/{attempt_id}/transcribe",
    response_model=SpeechTranscriptResponse,
    response_model_exclude_none=True,
)
def transcribe_audio(
    attempt_id: str,
    user: CurrentUser,
    session: SessionDependency,
    request: Request,
) -> SpeechTranscriptResponse:
    result = SpeechToTextService(
        session,
        request.app.state.private_audio_storage,
        request.app.state.speech_to_text_provider,
    ).transcribe(
        user_id=user.id,
        attempt_id=attempt_id,
        include_vocal_emotion=bool(getattr(user, "vocal_emotion_enabled", True)),
    )
    return SpeechTranscriptResponse(
        transcript=result.text,
        vocal_emotion=result.vocal_emotion,
    )
