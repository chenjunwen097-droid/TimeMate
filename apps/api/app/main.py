from datetime import UTC, datetime

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from sqlalchemy import Engine

from app.auth.router import router as auth_router
from app.couples.router import router as couples_router
from app.db import build_engine, build_session_factory
from app.dependencies import DependencyProbe, ServiceDependencyProbe
from app.errors import register_exception_handlers
from app.messages.router import router as messages_router
from app.partner_status.router import router as partner_status_router
from app.private_vent.router import router as private_vent_router
from app.providers.speech_to_text import (
    LocalSpeechToTextProvider,
    SpeechToTextProvider,
)
from app.providers.text_analysis import (
    LocalChineseResponseGuidanceProvider,
    LocalChineseTextAnalysisProvider,
    ResponseGuidanceProvider,
    TextAnalysisProvider,
)
from app.realtime.broker import CoupleEventBroker
from app.response_guidance.router import router as response_guidance_router
from app.settings import Settings, get_settings
from app.storage.private_audio import PrivateAudioStorage, S3PrivateAudioStorage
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
) -> FastAPI:
    app_settings = settings or get_settings()
    engine = auth_engine or build_engine(app_settings.database_url)
    app = FastAPI(
        title="TimeMate API",
        version=app_settings.version,
        description="Backend API for TimeMate.",
    )
    app.state.settings = app_settings
    app.state.dependency_probe = dependency_probe or ServiceDependencyProbe(app_settings)
    app.state.auth_engine = engine
    app.state.session_factory = build_session_factory(engine)
    app.state.realtime_broker = CoupleEventBroker()
    app.state.partner_status_clock = lambda: datetime.now(UTC)
    app.state.private_vent_provider = private_vent_provider or LocalChineseTextAnalysisProvider()
    app.state.private_audio_storage = private_audio_storage or S3PrivateAudioStorage(app_settings)
    app.state.speech_to_text_provider = speech_to_text_provider or LocalSpeechToTextProvider()
    app.state.response_guidance_provider = (
        response_guidance_provider or LocalChineseResponseGuidanceProvider()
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
        allow_headers=["Accept", "Authorization", "Content-Type"],
    )
    register_exception_handlers(app)
    app.include_router(auth_router, prefix="/api/v1")
    app.include_router(couples_router, prefix="/api/v1")
    app.include_router(messages_router, prefix="/api/v1")
    app.include_router(partner_status_router, prefix="/api/v1")
    app.include_router(private_vent_router, prefix="/api/v1")
    app.include_router(response_guidance_router, prefix="/api/v1")
    app.include_router(understanding_feedback_router, prefix="/api/v1")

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
