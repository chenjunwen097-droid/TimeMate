import argparse
import logging
from datetime import UTC, datetime

from app.ai.consolidation import (
    DEFAULT_SHARD_SLOTS,
    ConsolidationReport,
    run_staggered_consolidation,
)
from app.couples.purge import PurgeReport, purge_expired_couples
from app.db import build_engine, build_session_factory
from app.observability import configure_logging
from app.private_vent.retention import RetentionReport, cleanup_private_vent_data
from app.providers.speech_to_text import create_speech_to_text_provider
from app.settings import get_settings
from app.storage.private_audio import S3PrivateAudioStorage
from app.storage.s3_clients import build_internal_s3_client
from app.storage.shared_media import S3SharedMediaStorage
from app.trace.retention import TraceRetentionReport, cleanup_expired_traces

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


def run_couple_retention_purge() -> PurgeReport:
    settings = get_settings()
    engine = build_engine(settings.database_url)
    session_factory = build_session_factory(engine)
    try:
        report = purge_expired_couples(
            session_factory=session_factory,
            storage=S3SharedMediaStorage(settings) if settings.s3_bucket else None,
        )
    finally:
        engine.dispose()
    logger.info("Couple retention purge completed: %s", report)
    return report


def run_staggered_memory_consolidation(
    *,
    slot: int | None = None,
    total_slots: int = DEFAULT_SHARD_SLOTS,
) -> ConsolidationReport:
    settings = get_settings()
    engine = build_engine(settings.database_url)
    session_factory = build_session_factory(engine)
    target_slot = datetime.now(UTC).hour % total_slots if slot is None else slot % total_slots
    speech_provider = create_speech_to_text_provider(
        base_url=settings.stt_base_url,
        model=settings.stt_model,
        language=settings.stt_language,
        timeout_seconds=settings.stt_timeout_seconds,
        api_key=settings.stt_api_key,
    )
    s3_client = build_internal_s3_client(settings) if settings.s3_bucket else None

    def _read_media(object_key: str) -> bytes | None:
        # Defense in depth: background jobs only ever read couple-shared
        # media, never private-vent / speech-to-text objects.
        if s3_client is None or not settings.s3_bucket:
            return None
        if not object_key.startswith("shared-media/") or ".." in object_key.split("/"):
            return None
        obj = s3_client.get_object(Bucket=settings.s3_bucket, Key=object_key)
        return obj["Body"].read()

    try:
        with session_factory() as session:
            report = run_staggered_consolidation(
                session,
                slot=target_slot,
                total_slots=total_slots,
                media_reader=_read_media if s3_client is not None else None,
                speech_provider=speech_provider,
            )
    finally:
        engine.dispose()
    logger.info("Staggered memory consolidation completed: %s", report)
    return report


def run_trace_retention() -> TraceRetentionReport:
    settings = get_settings()
    engine = build_engine(settings.database_url)
    try:
        report = cleanup_expired_traces(
            session_factory=build_session_factory(engine),
            retention_days=settings.trace_retention_days,
        )
    finally:
        engine.dispose()
    logger.info("MaMai trace retention completed: %s", report)
    return report


def main() -> None:
    parser = argparse.ArgumentParser(description="Run TimeMate scheduled maintenance jobs.")
    parser.add_argument(
        "--job",
        choices=("retention", "consolidation", "purge", "trace-retention", "all"),
        default="retention",
    )
    parser.add_argument("--slot", type=int, default=None)
    parser.add_argument("--total-slots", type=int, default=DEFAULT_SHARD_SLOTS)
    args = parser.parse_args()

    # Without this, logger.info report lines (purge/retention counts) are
    # swallowed: the root logger defaults to WARNING with no handler.
    configure_logging(get_settings().log_level)

    if args.job in ("purge", "all"):
        run_couple_retention_purge()
    if args.job in ("retention", "all"):
        run_private_vent_retention()
    if args.job in ("trace-retention", "all"):
        run_trace_retention()
    if args.job in ("consolidation", "all"):
        run_staggered_memory_consolidation(slot=args.slot, total_slots=args.total_slots)


if __name__ == "__main__":
    main()
