from fastapi import FastAPI

from app.errors import register_exception_handlers
from app.settings import Settings, get_settings


def create_app(settings: Settings | None = None) -> FastAPI:
    app_settings = settings or get_settings()
    app = FastAPI(
        title="TimeMate API",
        version=app_settings.version,
        description="Backend API for TimeMate.",
    )
    app.state.settings = app_settings

    register_exception_handlers(app)

    @app.get("/api/v1/health", tags=["system"])
    async def health() -> dict[str, str]:
        return {
            "status": "ok",
            "service": app_settings.service_name,
            "version": app_settings.version,
        }

    return app


app = create_app()
