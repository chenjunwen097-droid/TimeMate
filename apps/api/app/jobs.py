import logging

from app.db import build_engine, build_session_factory
from app.private_vent.retention import RetentionReport, cleanup_private_vent_data
from app.settings import get_settings
from app.storage.private_audio import S3PrivateAudioStorage

logger = logging.getLogger(__name__)


def run_private_vent_retention() -> RetentionReport:
    settings = get_settings()
    engine = build_engine(settings.database_url)
    session_factory = build_session_factory(engine)
    try:
        report = cleanup_private_vent_data(
            session_factory=session_factory,
            storage=S3PrivateAudioStorage(settings),
        )
    finally:
        engine.dispose()
    logger.info("Private Vent retention completed: %s", report)
    return report


if __name__ == "__main__":
    run_private_vent_retention()
