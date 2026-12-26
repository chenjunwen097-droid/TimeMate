import os
from collections.abc import Mapping

from starlette.middleware.cors import CORSMiddleware

from .config import parse_cors_origins


def configure_cors(app, env: Mapping[str, str] | None = None) -> None:
    environment = os.environ if env is None else env
    dev_enabled = environment.get("TIMEMATE_CORS_DEV", "").strip().lower() in (
        "1",
        "true",
        "yes",
        "on",
    )
    origins = ["*"] if dev_enabled else parse_cors_origins(
        environment.get("TIMEMATE_CORS_ORIGINS", "")
    )
    if not origins:
        return

    app.add_middleware(
        CORSMiddleware,
        allow_origins=origins,
        allow_methods=["GET", "POST", "OPTIONS"],
        allow_headers=["Authorization", "Content-Type", "Idempotency-Key"],
        allow_credentials=False,
        max_age=600,
    )
