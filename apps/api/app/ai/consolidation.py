from __future__ import annotations

import hashlib
import json
import logging
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from typing import Any

from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from app.ai.memory import L3_RETENTION_TTL, MemoryManager
from app.models import AssistantMessage, Couple, Message, RelationshipEvaluation, User
from app.providers.speech_to_text import SpeechToTextProvider, TranscriptResult
from app.storage.object_keys import is_couple_shared_media_key

logger = logging.getLogger(__name__)

DEFAULT_SHARD_SLOTS = 24
MAX_VOICES_PER_COUPLE_PER_RUN = 10
BATCH_SIZE = 50


def _as_utc(value: datetime) -> datetime:
    if value.tzinfo is None:
        return value.replace(tzinfo=UTC)
    return value.astimezone(UTC)


def compute_shard_slot(entity_id: str, total_slots: int = DEFAULT_SHARD_SLOTS) -> int:
    """Deterministically assign a user or couple ID to a staggered background slot."""
    if total_slots <= 1:
        return 0
    digest = hashlib.sha256(entity_id.encode("utf-8")).digest()
    return int.from_bytes(digest[:4], "big") % total_slots


@dataclass(frozen=True)
class ConsolidationReport:
    slot: int
    total_slots: int
    users_scanned: int
    l2_memories_updated: int
    couples_scanned: int
    authorized_voices_analyzed: int
    l3_summaries_recorded: int


def run_staggered_consolidation(
    session: Session,
    *,
    slot: int,
    total_slots: int = DEFAULT_SHARD_SLOTS,
    media_reader: Any | None = None,
    speech_provider: SpeechToTextProvider | None = None,
    now: datetime | None = None,
) -> ConsolidationReport:
    """Run one sharded slot of L2 private memory & L3 authorized couple voice consolidation.

    Strictly enforces ADR-0001 & ADR-0020:
    - L2 private memories are extracted per-user from that user's own Assistant Conversation only.
    - L3 couple voice emotion analysis runs ONLY for active couples where BOTH members have
      enabled Agent Monitoring Consent, and ONLY on voice messages created at or after
      `monitoring_enabled_at`.
    """
    current_time = _as_utc(now or datetime.now(UTC))
    normalized_slot = slot % max(1, total_slots)
    lookback_start = current_time - timedelta(hours=24)

    users_scanned = 0
    l2_memories_updated = 0
    # Batched by id (not full-table load), commit per batch, one user's
    # failure does not roll back everyone else.
    user_ids = [
        uid
        for uid in session.scalars(select(User.id).order_by(User.id)).all()
        if compute_shard_slot(uid, total_slots) == normalized_slot
    ]
    for start in range(0, len(user_ids), BATCH_SIZE):
        for user_id in user_ids[start : start + BATCH_SIZE]:
            users_scanned += 1
            try:
                recent_turns = session.scalars(
                    select(AssistantMessage)
                    .where(
                        AssistantMessage.user_id == user_id,
                        AssistantMessage.role == "user",
                        AssistantMessage.created_at >= lookback_start,
                    )
                    .order_by(AssistantMessage.created_at.asc())
                    .limit(40)
                ).all()
                for turn in recent_turns:
                    saved = MemoryManager.extract_private_memories_from_turn(
                        session,
                        user_id=user_id,
                        user_text=turn.content,
                        now=current_time,
                    )
                    l2_memories_updated += len(saved)
            except Exception:
                session.rollback()
                logger.exception("consolidation L2 failed for user %s", user_id)
        session.commit()

    couples_scanned = 0
    authorized_voices_analyzed = 0
    l3_summaries_recorded = 0

    couple_ids = [
        cid
        for cid in session.scalars(
            select(Couple.id).where(Couple.unlinked_at.is_(None)).order_by(Couple.id)
        ).all()
        if compute_shard_slot(cid, total_slots) == normalized_slot
    ]
    for couple_id in couple_ids:
        couple = session.scalar(
            select(Couple).options(selectinload(Couple.members)).where(Couple.id == couple_id)
        )
        if couple is None:
            continue
        if len(couple.members) != 2 or any(
            member.monitoring_consent_at is None for member in couple.members
        ):
            continue

        couples_scanned += 1
        monitoring_enabled_at = max(
            _as_utc(member.monitoring_consent_at)
            for member in couple.members
            if member.monitoring_consent_at is not None
        )

        voice_messages = session.scalars(
            select(Message)
            .where(
                Message.couple_id == couple.id,
                Message.message_type == "voice",
                Message.recalled_at.is_(None),
                Message.created_at >= monitoring_enabled_at,
                ~Message.metadata_json.contains('"background_vocal_emotion_checked":true'),
            )
            .order_by(Message.created_at.asc(), Message.id.asc())
            .limit(MAX_VOICES_PER_COUPLE_PER_RUN)
        ).all()

        analyzed_for_couple = 0
        detected_emotions: list[str] = []
        analyzed_times: list[datetime] = []
        for msg in voice_messages:
            if analyzed_for_couple >= MAX_VOICES_PER_COUPLE_PER_RUN:
                break
            meta = dict(msg.message_metadata)
            if meta.get("background_vocal_emotion_checked"):
                continue
            object_key = meta.get("object_key")
            if (
                not is_couple_shared_media_key(object_key, couple.id)
                or media_reader is None
                or speech_provider is None
            ):
                continue

            content_type = str(meta.get("content_type") or "audio/m4a")
            try:
                audio_bytes = media_reader(object_key)
                if not audio_bytes:
                    continue
                result = TranscriptResult.model_validate(
                    speech_provider.transcribe(audio_bytes, content_type)
                )
            except Exception:
                logger.warning(
                    "Skipping background vocal emotion analysis for message %s",
                    msg.id,
                )
                continue

            # Re-read fresh metadata and merge only our keys so a
            # concurrent transcript/caption write is not clobbered.
            session.refresh(msg)
            fresh = dict(msg.message_metadata)
            if result.text and not fresh.get("transcript"):
                fresh["transcript"] = result.text
            if result.vocal_emotion:
                fresh["vocal_emotion"] = result.vocal_emotion
                detected_emotions.append(result.vocal_emotion)
            fresh["background_vocal_emotion_checked"] = True
            msg.metadata_json = json.dumps(fresh, ensure_ascii=False, separators=(",", ":"))
            analyzed_for_couple += 1
            authorized_voices_analyzed += 1
            analyzed_times.append(_as_utc(msg.created_at))

        if detected_emotions:
            from collections import Counter
            from uuid import uuid4

            counts = Counter(detected_emotions)
            distribution = "、".join(
                f"{emotion}×{count}" for emotion, count in counts.most_common()
            )
            session.add(
                RelationshipEvaluation(
                    id=str(uuid4()),
                    couple_id=couple.id,
                    state="normal",
                    confidence=0.7,
                    signals=[f"vocal_emotion:{e}" for e in counts],
                    rolling_summary=f"近期授权语音情绪分布：{distribution}。",
                    should_notify=False,
                    notified_at=None,
                    window_start_at=min(analyzed_times) if analyzed_times else current_time,
                    window_end_at=max(analyzed_times) if analyzed_times else current_time,
                    rounds_analyzed=analyzed_for_couple,
                    evaluated_at=current_time,
                    expires_at=current_time + L3_RETENTION_TTL,
                )
            )
            l3_summaries_recorded += 1
        session.commit()  # per-couple transaction, not one giant batch
    return ConsolidationReport(
        slot=normalized_slot,
        total_slots=total_slots,
        users_scanned=users_scanned,
        l2_memories_updated=l2_memories_updated,
        couples_scanned=couples_scanned,
        authorized_voices_analyzed=authorized_voices_analyzed,
        l3_summaries_recorded=l3_summaries_recorded,
    )
