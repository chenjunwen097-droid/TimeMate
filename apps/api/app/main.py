from datetime import UTC, datetime

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from sqlalchemy import Engine

from app.ai.harness import (
    HarnessResponseGuidanceProvider,
    HarnessTextAnalysisProvider,
    MaMaiHarness,
)
from app.ai.providers import AIProviderRouter
from app.ai.rag import KnowledgeRetriever
from app.auth.email_sender import EmailSender
from app.auth.router import router as auth_router
from app.common_memories.router import router as common_memories_router
from app.couples.router import router as couples_router
from app.db import build_engine, build_session_factory
from app.dependencies import DependencyProbe, ServiceDependencyProbe
from app.diaries.router import router as diaries_router
from app.doll_light.router import router as doll_light_router
from app.errors import register_exception_handlers
from app.mamai.router import router as mamai_router
from app.media.router import router as media_router
from app.messages.router import router as messages_router
from app.monitoring.router import router as monitoring_router
from app.observability import RequestIdMiddleware, configure_logging
from app.private_vent.router import router as private_vent_router
from app.providers.speech_to_text import (
    SpeechToTextProvider,
    create_speech_to_text_provider,
)
from app.providers.text_analysis import (
    ResponseGuidanceProvider,
    TextAnalysisProvider,
)
from app.push.router import router as push_router
from app.push.sender import JPushSender, PushSender
from app.rate_limit import QuotaMiddleware, RateLimiter
from app.realtime.broker import CoupleEventBroker, RoomPresenceTracker
from app.response_guidance.router import router as response_guidance_router
from app.room.router import router as room_router
from app.settings import Settings, get_settings
from app.speech_to_text.router import router as speech_to_text_router
from app.status_cards.router import router as status_cards_router
from app.storage.private_audio import PrivateAudioStorage, S3PrivateAudioStorage
from app.storage.shared_media import S3SharedMediaStorage, SharedMediaStorage
from app.trace.recorder import TraceRecorder
from app.trace.router import router as trace_router
from app.understanding_feedback.router import (
    router as understanding_feedback_router,
)


def create_app(
    settings: Settings | None = None,
    dependency_probe: DependencyProbe | None = None,
    auth_engine: Engine | None = None,
    private_vent_provider: TextAnalysisProvider | None = None,
    private_audio_storage: PrivateAudioStorage | None = None,
    speech_to_text_provider: SpeechToTextProvider | None = None,
    response_guidance_provider: ResponseGuidanceProvider | None = None,
    media_storage: SharedMediaStorage | None = None,
    rate_limiter: RateLimiter | None = None,
    push_sender: PushSender | None = None,
) -> FastAPI:
    app_settings = settings or get_settings()
    configure_logging(app_settings.log_level)
    engine = auth_engine or build_engine(app_settings.database_url)
    docs_enabled = not app_settings.is_production
    app = FastAPI(
        title="TimeMate API",
        version=app_settings.version,
        description="Backend API for TimeMate.",
        docs_url="/docs" if docs_enabled else None,
        redoc_url="/redoc" if docs_enabled else None,
        openapi_url="/openapi.json" if docs_enabled else None,
    )
    app.state.settings = app_settings
    app.state.rate_limiter = rate_limiter or RateLimiter(app_settings)
    app.state.dependency_probe = dependency_probe or ServiceDependencyProbe(app_settings)
    app.state.auth_engine = engine
    app.state.session_factory = build_session_factory(engine)
    app.state.realtime_broker = CoupleEventBroker()
    app.state.room_presence = RoomPresenceTracker()
    app.state.status_card_clock = lambda: datetime.now(UTC)
    app.state.memory_clock = lambda: datetime.now(UTC)
    app.state.mamai_clock = lambda: datetime.now(UTC)
    app.state.monitoring_clock = lambda: datetime.now(UTC)
    app.state.room_clock = lambda: datetime.now(UTC)
    ai_router = AIProviderRouter(app_settings)
    rag_retriever = KnowledgeRetriever(
        session_factory=app.state.session_factory,
        router=ai_router,
    )
    ai_harness = MaMaiHarness(
        app_settings,
        router=ai_router,
        rag_retriever=rag_retriever,
        trace_recorder=TraceRecorder(
            session_factory=app.state.session_factory,
            enabled=app_settings.trace_enabled,
        ),
    )
    app.state.ai_harness = ai_harness
    app.state.private_vent_provider = private_vent_provider or HarnessTextAnalysisProvider(
        ai_harness
    )
    app.state.private_audio_storage = private_audio_storage or S3PrivateAudioStorage(app_settings)
    app.state.speech_to_text_provider = speech_to_text_provider or create_speech_to_text_provider(
        base_url=app_settings.stt_base_url,
        model=app_settings.stt_model,
        language=app_settings.stt_language,
        timeout_seconds=app_settings.stt_timeout_seconds,
        api_key=app_settings.stt_api_key,
    )
    app.state.response_guidance_provider = (
        response_guidance_provider or HarnessResponseGuidanceProvider(ai_harness)
    )
    app.state.media_storage = media_storage or S3SharedMediaStorage(app_settings)
    app.state.email_sender = EmailSender(app_settings)
    app.state.push_sender = push_sender or JPushSender(app_settings)

    app.add_middleware(
        QuotaMiddleware,
        settings=app_settings,
        limiter=app.state.rate_limiter,
    )
    app.add_middleware(
        CORSMiddleware,
        allow_origins=app_settings.cors_origins,
        allow_origin_regex=(
            r"^http://(localhost|127\.0\.0\.1)(:\d+)?$"
            if app_settings.environment == "development"
            else None
        ),
        allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
        allow_headers=["Accept", "Authorization", "Content-Type", "Idempotency-Key"],
    )
    app.add_middleware(RequestIdMiddleware)
    register_exception_handlers(app)
    app.include_router(auth_router, prefix="/api/v1")
    app.include_router(couples_router, prefix="/api/v1")
    app.include_router(messages_router, prefix="/api/v1")
    app.include_router(media_router, prefix="/api/v1")
    app.include_router(common_memories_router, prefix="/api/v1")
    app.include_router(status_cards_router, prefix="/api/v1")
    app.include_router(private_vent_router, prefix="/api/v1")
    app.include_router(response_guidance_router, prefix="/api/v1")
    app.include_router(speech_to_text_router, prefix="/api/v1")
    app.include_router(understanding_feedback_router, prefix="/api/v1")
    app.include_router(mamai_router, prefix="/api/v1")
    app.include_router(monitoring_router, prefix="/api/v1")
    app.include_router(diaries_router, prefix="/api/v1")
    app.include_router(room_router, prefix="/api/v1")
    app.include_router(doll_light_router, prefix="/api/v1")
    app.include_router(push_router, prefix="/api/v1")
    app.include_router(trace_router, prefix="/api/v1")

    @app.get("/api/v1/health", tags=["system"])
    async def health() -> dict[str, str]:
        return {
            "status": "ok",
            "service": app_settings.service_name,
            "version": app_settings.version,
        }

    @app.get("/api/v1/health/dependencies", tags=["system"])
    async def dependency_health() -> JSONResponse:
        checks = app.state.dependency_probe.check()
        ready = all(checks.values())
        payload = {
            "status": "ok" if ready else "degraded",
            "dependencies": {
                name: "ready" if available else "unavailable" for name, available in checks.items()
            },
        }
        return JSONResponse(status_code=200 if ready else 503, content=payload)

    return app


app = create_app()
