from fastapi import FastAPI
from fastapi.responses import JSONResponse

from app.dependencies import DependencyProbe, ServiceDependencyProbe
from app.errors import register_exception_handlers
from app.settings import Settings, get_settings


def create_app(
    settings: Settings | None = None,
    dependency_probe: DependencyProbe | None = None,
) -> FastAPI:
    app_settings = settings or get_settings()
    app = FastAPI(
        title="TimeMate API",
        version=app_settings.version,
        description="Backend API for TimeMate.",
    )
    app.state.settings = app_settings
    app.state.dependency_probe = dependency_probe or ServiceDependencyProbe(app_settings)

    register_exception_handlers(app)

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
