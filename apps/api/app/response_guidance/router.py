from fastapi import APIRouter, Request

from app.auth.dependencies import CurrentUser, SessionDependency
from app.monitoring.service import MonitoringService
from app.providers.text_analysis import ResponseGuidanceProvider
from app.response_guidance.schemas import (
    CheckResponseDraftRequest,
    ResponseDraftCheck,
    ResponseGuidanceResponse,
)
from app.response_guidance.service import ResponseGuidanceService

router = APIRouter(prefix="/messages", tags=["response-guidance"])


@router.post(
    "/{message_id}/response-guidance",
    response_model=ResponseGuidanceResponse,
)
def generate_response_guidance(
    message_id: str,
    user: CurrentUser,
    session: SessionDependency,
    request: Request,
) -> ResponseGuidanceResponse:
    provider: ResponseGuidanceProvider = request.app.state.response_guidance_provider
    monitoring = MonitoringService(
        session,
        request.app.state.ai_harness,
        clock=getattr(request.app.state, "monitoring_clock", None),
    )
    message, result = ResponseGuidanceService(
        session,
        provider,
        audio_storage=getattr(request.app.state, "private_audio_storage", None),
        speech_provider=getattr(request.app.state, "speech_to_text_provider", None),
        on_transcript_persisted=lambda mid, text: monitoring.on_multimodal_metadata_persisted(
            mid, text=text, source="transcript"
        ),
    ).generate(
        user_id=user.id,
        message_id=message_id,
    )
    return ResponseGuidanceResponse(
        source_message_id=message.id,
        guidance=result.guidance,
        context=result.context,
    )


@router.post(
    "/{message_id}/response-guidance/check",
    response_model=ResponseDraftCheck,
)
def check_response_draft(
    message_id: str,
    payload: CheckResponseDraftRequest,
    user: CurrentUser,
    session: SessionDependency,
    request: Request,
) -> ResponseDraftCheck:
    provider: ResponseGuidanceProvider = request.app.state.response_guidance_provider
    return ResponseGuidanceService(session, provider).check(
        user_id=user.id,
        message_id=message_id,
        draft=payload.draft,
    )
