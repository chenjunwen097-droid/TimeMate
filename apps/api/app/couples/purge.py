"""Unlink retention purge (B3).

Unlinking marks a couple with ``retention_expires_at = unlinked_at + 30d``;
this job is the executor that makes the promise real. For every expired
couple it deletes, in order:

1. Objects: everything under ``shared-media/{couple_id}/`` and
   ``room-prints/{couple_id}/`` (listed by prefix, so orphan uploads that
   never became a message are covered too) plus darkroom negative-cache
   objects referenced by the couple's prints.
2. Rows: conflict analyses, relationship evaluations, doll miss events,
   darkroom prints, room state, status cards, message reads/deletions/
   understanding feedback, messages, any leftover members, and finally the
   couple row itself. MaMai episodes keep existing with their anchor
   detached; users, diaries, private vents and other personal data are not
   couple data and are left alone.

Idempotent and retry-safe: if any object deletion fails, the couple's rows
are kept untouched so the next run retries the whole couple; already
deleted objects simply stay deleted.
"""

from __future__ import annotations

import logging
from dataclasses import dataclass, field
from datetime import UTC, datetime, timedelta
from typing import Protocol

from sqlalchemy import delete, select, update
from sqlalchemy.orm import Session, sessionmaker

from app.models import (
    AssistantEpisode,
    ConflictAnalysis,
    Couple,
    CoupleMember,
    CoupleRoomState,
    DollMissEvent,
    Message,
    MessageDeletion,
    MessageRead,
    RelationshipEvaluation,
    RoomDarkroomPrint,
    StatusCard,
    UnderstandingFeedback,
)
from app.storage.object_keys import is_room_photo_key

logger = logging.getLogger(__name__)

RETENTION_PERIOD = timedelta(days=30)


class PurgeStorage(Protocol):
    def delete(self, object_key: str) -> None: ...

    def list_object_keys(self, prefix: str) -> list[str]: ...


@dataclass
class PurgeReport:
    couples_purged: int = 0
    couples_failed: int = 0
    objects_deleted: int = 0
    object_delete_failures: int = 0
    rows_deleted: dict[str, int] = field(default_factory=dict)


def _as_utc(value: datetime) -> datetime:
    if value.tzinfo is None:
        return value.replace(tzinfo=UTC)
    return value.astimezone(UTC)


def _expired_couple_ids(session: Session, now: datetime) -> list[str]:
    couples = session.scalars(
        select(Couple).where(Couple.unlinked_at.is_not(None))
    ).all()
    expired: list[str] = []
    for couple in couples:
        deadline = couple.retention_expires_at
        if deadline is None and couple.unlinked_at is not None:
            deadline = _as_utc(couple.unlinked_at) + RETENTION_PERIOD
        if deadline is not None and _as_utc(deadline) <= now:
            expired.append(couple.id)
    return expired


def _collect_object_keys(
    session: Session, couple_id: str, storage: PurgeStorage | None
) -> set[str]:
    keys: set[str] = set()
    if storage is not None:
        for prefix in (f"shared-media/{couple_id}/", f"room-prints/{couple_id}/"):
            try:
                keys.update(storage.list_object_keys(prefix))
            except Exception:
                logger.exception("Purge: listing %s failed", prefix)
                raise
    prints = session.scalars(
        select(RoomDarkroomPrint).where(RoomDarkroomPrint.couple_id == couple_id)
    ).all()
    for print_record in prints:
        for key in (print_record.photo_object_key, print_record.negative_object_key):
            if key and is_room_photo_key(key, couple_id):
                keys.add(key)
    return keys


def _delete_rows(session: Session, couple_id: str, report: PurgeReport) -> None:
    message_ids = list(
        session.scalars(select(Message.id).where(Message.couple_id == couple_id))
    )

    def _run(label: str, statement) -> None:
        result = session.execute(statement)
        report.rows_deleted[label] = report.rows_deleted.get(label, 0) + int(
            result.rowcount or 0
        )

    if message_ids:
        _run(
            "understanding_feedback",
            delete(UnderstandingFeedback).where(
                UnderstandingFeedback.message_id.in_(message_ids)
            ),
        )
        _run(
            "message_reads",
            delete(MessageRead).where(MessageRead.message_id.in_(message_ids)),
        )
        _run(
            "message_deletions",
            delete(MessageDeletion).where(MessageDeletion.message_id.in_(message_ids)),
        )
        # Personal MaMai episodes survive; detach their couple-message anchor.
        session.execute(
            update(AssistantEpisode)
            .where(AssistantEpisode.anchor_message_id.in_(message_ids))
            .values(anchor_message_id=None)
        )
    _run(
        "conflict_analyses",
        delete(ConflictAnalysis).where(ConflictAnalysis.couple_id == couple_id),
    )
    _run(
        "relationship_evaluations",
        delete(RelationshipEvaluation).where(
            RelationshipEvaluation.couple_id == couple_id
        ),
    )
    _run(
        "doll_miss_events",
        delete(DollMissEvent).where(DollMissEvent.couple_id == couple_id),
    )
    _run(
        "room_darkroom_prints",
        delete(RoomDarkroomPrint).where(RoomDarkroomPrint.couple_id == couple_id),
    )
    _run(
        "couple_room_states",
        delete(CoupleRoomState).where(CoupleRoomState.couple_id == couple_id),
    )
    _run("status_cards", delete(StatusCard).where(StatusCard.couple_id == couple_id))
    _run("messages", delete(Message).where(Message.couple_id == couple_id))
    _run(
        "couple_members",
        delete(CoupleMember).where(CoupleMember.couple_id == couple_id),
    )
    _run("couples", delete(Couple).where(Couple.id == couple_id))


def purge_expired_couples(
    *,
    session_factory: sessionmaker[Session],
    storage: PurgeStorage | None,
    now: datetime | None = None,
) -> PurgeReport:
    current = _as_utc(now or datetime.now(UTC))
    report = PurgeReport()
    with session_factory() as session:
        couple_ids = _expired_couple_ids(session, current)
    for couple_id in couple_ids:
        with session_factory() as session:
            couple = session.get(Couple, couple_id)
            if couple is None or couple.unlinked_at is None:
                continue
            try:
                object_keys = _collect_object_keys(session, couple_id, storage)
            except Exception:
                report.couples_failed += 1
                report.object_delete_failures += 1
                continue
            failures = 0
            if storage is not None:
                for key in sorted(object_keys):
                    try:
                        storage.delete(key)
                        report.objects_deleted += 1
                    except Exception:
                        failures += 1
                        logger.exception("Purge: deleting object %s failed", key)
            if failures:
                # Keep every row so the next run retries this couple whole.
                report.couples_failed += 1
                report.object_delete_failures += failures
                continue
            _delete_rows(session, couple_id, report)
            session.commit()
            report.couples_purged += 1
    logger.info("Couple retention purge completed: %s", report)
    return report
