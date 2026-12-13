from fastapi import APIRouter, Request, Response, status

from app.auth.dependencies import CurrentUser, SessionDependency
from app.models import PrivateVentSession
from app.private_vent.audio import PrivateVentAudioService
from app.private_vent.schemas import (
    AudioUploadTargetResponse,
    CreateAudioUploadRequest,
    CreatePrivateVentRequest,
    PrivateVentResponse,
)
from app.private_vent.service import PrivateVentService
from app.providers.speech_to_text import SpeechToTextProvider
from app.providers.text_analysis import (
    ExpressionDrafts,
    ReflectionAnalysis,
    TextAnalysisProvider,
)
from app.storage.private_audio import PrivateAudioStorage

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
        input_mode=reflection.input_mode,
        transcript=reflection.transcript,
    )


@router.post(
    "/audio/uploads",
    response_model=AudioUploadTargetResponse,
    status_code=status.HTTP_201_CREATED,
)
def create_audio_upload_target(
    payload: CreateAudioUploadRequest,
    user: CurrentUser,
    session: SessionDependency,
    request: Request,
) -> AudioUploadTargetResponse:
    storage: PrivateAudioStorage = request.app.state.private_audio_storage
    provider: TextAnalysisProvider = request.app.state.private_vent_provider
    speech: SpeechToTextProvider = request.app.state.speech_to_text_provider
    attempt, target = PrivateVentAudioService(
        session,
        storage,
        speech,
        provider,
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
    "/audio/{attempt_id}/transcribe",
    response_model=PrivateVentResponse,
)
def transcribe_private_audio(
    attempt_id: str,
    user: CurrentUser,
    session: SessionDependency,
    request: Request,
) -> PrivateVentResponse:
    storage: PrivateAudioStorage = request.app.state.private_audio_storage
    provider: TextAnalysisProvider = request.app.state.private_vent_provider
    speech: SpeechToTextProvider = request.app.state.speech_to_text_provider
    reflection = PrivateVentAudioService(
        session,
        storage,
        speech,
        provider,
    ).transcribe(
        user_id=user.id,
        attempt_id=attempt_id,
    )
    return _response(reflection)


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
        storage=getattr(request.app.state, "private_audio_storage", None),
    )
    return Response(status_code=status.HTTP_204_NO_CONTENT)
