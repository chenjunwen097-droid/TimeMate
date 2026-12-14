from __future__ import annotations

from dataclasses import dataclass
from datetime import UTC, datetime, timedelta

from sqlalchemy import delete, select
from sqlalchemy.orm import Session, sessionmaker

from app.models.trace import MaMaiTrace, MaMaiTraceSpan


@dataclass(frozen=True)
class TraceRetentionReport:
    traces_deleted: int
    retention_days: int


def cleanup_expired_traces(
    *,
    session_factory: sessionmaker[Session],
    retention_days: int = 90,
    now: datetime | None = None,
) -> TraceRetentionReport:
    cutoff = (now or datetime.now(UTC)) - timedelta(days=max(1, retention_days))
    with session_factory() as session:
        ids = list(
            session.scalars(select(MaMaiTrace.id).where(MaMaiTrace.created_at < cutoff)).all()
        )
        if ids:
            session.execute(delete(MaMaiTraceSpan).where(MaMaiTraceSpan.trace_id.in_(ids)))
            session.execute(delete(MaMaiTrace).where(MaMaiTrace.id.in_(ids)))
            session.commit()
    return TraceRetentionReport(traces_deleted=len(ids), retention_days=retention_days)
