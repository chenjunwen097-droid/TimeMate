from dataclasses import dataclass
from datetime import UTC, datetime

from sqlalchemy import and_, or_, select
from sqlalchemy.orm import Session, sessionmaker

from app.models import PrivateVentAudioAttempt, PrivateVentSession


@dataclass
class RetentionReport:
    reflections_deleted: int = 0
    audio_attempts_deleted: int = 0
    audio_cleanup_failures: int = 0


class PrivateAudioDeleter:
    def delete(self, object_key: str) -> None: ...


def cleanup_private_vent_data(
    *,
    session_factory: sessionmaker[Session],
    storage: PrivateAudioDeleter,
    now: datetime | None = None,
) -> RetentionReport:
    current = now or datetime.now(UTC)
    report = RetentionReport()
    with session_factory() as session:
        expired_reflections = session.scalars(
            select(PrivateVentSession).where(PrivateVentSession.expires_at <= current)
        ).all()
        expired_ids = [reflection.id for reflection in expired_reflections]
        attempts = session.scalars(
            select(PrivateVentAudioAttempt).where(
                or_(
                    and_(
                        PrivateVentAudioAttempt.state == "failed",
                        PrivateVentAudioAttempt.retry_expires_at <= current,
                    ),
                    and_(
                        PrivateVentAudioAttempt.state != "failed",
                        PrivateVentAudioAttempt.upload_expires_at <= current,
                    ),
                    PrivateVentAudioAttempt.reflection_id.in_(expired_ids)
                    if expired_ids
                    else False,
                )
            )
        ).all()
        for attempt in attempts:
            try:
                storage.delete(attempt.object_key)
            except Exception:
                report.audio_cleanup_failures += 1
                attempt.transcript = None
            else:
                session.delete(attempt)
                report.audio_attempts_deleted += 1

        for reflection in expired_reflections:
            session.delete(reflection)
        report.reflections_deleted = len(expired_reflections)
        session.commit()
    return report
