from __future__ import annotations

from datetime import UTC, datetime, timedelta
from uuid import uuid4

from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from app.ai.verifier import sanitize_summary, validate_safe_output
from app.models.monitoring import RelationshipEvaluation, UserPrivateMemory

MAX_PRIVATE_MEMORIES = 15
PRIVATE_MEMORY_TTL = timedelta(days=60)
L3_TIMELINE_LIMIT = 10
L3_RETENTION_TTL = timedelta(days=30)

VALID_MEMORY_CATEGORIES: tuple[str, ...] = (
    "communication_preference",
    "emotional_trigger",
    "soothing_style",
)

_CATEGORY_LABELS: dict[str, str] = {
    "communication_preference": "沟通偏好",
    "emotional_trigger": "情绪触发点",
    "soothing_style": "安抚方式",
}

_EXTRACTION_RULES: tuple[tuple[str, str, tuple[str, ...]], ...] = (
    (
        "communication_preference",
        "希望伴侣忙碌前提前打招呼或报备",
        ("提前说", "提前打个招呼", "报备", "忙前告诉我", "提前告诉我"),
    ),
    (
        "communication_preference",
        "希望用温和直接商量替代说反话或指责",
        ("好好商量", "直接说清楚", "不喜欢说教", "不喜欢反话", "不想猜"),
    ),
    (
        "emotional_trigger",
        "长时间失联或等不到回复容易感到发慌不安",
        ("失联", "不回消息", "已读不回", "等不到回复", "突然消失", "联系不上"),
    ),
    (
        "emotional_trigger",
        "纯文字回复过短或语气生硬时容易心里发紧",
        ("句号", "回得很短", "语气很冷", "敷衍", "只回一个字"),
    ),
    (
        "soothing_style",
        "难受时更希望先被共情拥抱，暂时不急着听道理",
        ("先抱抱", "不要讲道理", "只想要安慰", "先哄哄", "先共情", "别分析对错"),
    ),
    (
        "soothing_style",
        "情绪过载时倾向约定回归时间先暂停降降温",
        ("先冷静", "缓一缓", "暂停一下", "明天再聊", "睡一觉再说"),
    ),
)


def _as_utc(value: datetime) -> datetime:
    if value.tzinfo is None:
        return value.replace(tzinfo=UTC)
    return value.astimezone(UTC)


class MemoryManager:
    """Manages L2 user-private profile memories and L3 couple evaluation timelines."""

    @staticmethod
    def list_private_memories(
        session: Session,
        *,
        user_id: str,
        now: datetime | None = None,
    ) -> list[UserPrivateMemory]:
        current_time = _as_utc(now or datetime.now(UTC))
        rows = session.scalars(
            select(UserPrivateMemory)
            .where(
                UserPrivateMemory.user_id == user_id,
                UserPrivateMemory.expires_at > current_time,
            )
            .order_by(
                UserPrivateMemory.last_confirmed_at.desc(),
                UserPrivateMemory.created_at.desc(),
                UserPrivateMemory.id.desc(),
            )
            .limit(MAX_PRIVATE_MEMORIES)
        ).all()
        return list(rows)

    @staticmethod
    def upsert_private_memory(
        session: Session,
        *,
        user_id: str,
        category: str,
        summary: str,
        confidence: float = 0.85,
        now: datetime | None = None,
    ) -> UserPrivateMemory | None:
        if category not in VALID_MEMORY_CATEGORIES:
            return None
        cleaned = summary.strip()[:240]
        if not cleaned or validate_safe_output(cleaned):
            return None

        current_time = _as_utc(now or datetime.now(UTC))
        expires_at = current_time + PRIVATE_MEMORY_TTL
        session.execute(
            delete(UserPrivateMemory).where(
                UserPrivateMemory.user_id == user_id,
                UserPrivateMemory.expires_at <= current_time,
            )
        )
        existing_rows = session.scalars(
            select(UserPrivateMemory).where(
                UserPrivateMemory.user_id == user_id,
                UserPrivateMemory.category == category,
            )
        ).all()
        for existing in existing_rows:
            if existing.summary.strip() == cleaned:
                existing.confidence = max(existing.confidence, min(1.0, confidence))
                existing.last_confirmed_at = current_time
                existing.expires_at = expires_at
                existing.updated_at = current_time
                session.flush()
                return existing

        record = UserPrivateMemory(
            id=str(uuid4()),
            user_id=user_id,
            category=category,
            summary=cleaned,
            confidence=max(0.1, min(1.0, confidence)),
            last_confirmed_at=current_time,
            expires_at=expires_at,
            created_at=current_time,
            updated_at=current_time,
        )
        session.add(record)
        session.flush()

        active_rows = session.scalars(
            select(UserPrivateMemory)
            .where(
                UserPrivateMemory.user_id == user_id,
                UserPrivateMemory.expires_at > current_time,
            )
            .order_by(
                UserPrivateMemory.last_confirmed_at.desc(),
                UserPrivateMemory.created_at.desc(),
                UserPrivateMemory.id.desc(),
            )
        ).all()
        if len(active_rows) > MAX_PRIVATE_MEMORIES:
            for overflow in active_rows[MAX_PRIVATE_MEMORIES:]:
                session.delete(overflow)
            session.flush()

        return record

    @staticmethod
    def delete_private_memory(
        session: Session,
        *,
        user_id: str,
        memory_id: str,
    ) -> bool:
        row = session.scalar(
            select(UserPrivateMemory).where(
                UserPrivateMemory.id == memory_id,
                UserPrivateMemory.user_id == user_id,
            )
        )
        if row is None:
            return False
        session.delete(row)
        session.commit()
        return True

    @staticmethod
    def clear_private_memories(session: Session, *, user_id: str) -> int:
        result = session.execute(
            delete(UserPrivateMemory).where(UserPrivateMemory.user_id == user_id)
        )
        session.commit()
        return int(result.rowcount or 0)

    @classmethod
    def extract_private_memories_from_turn(
        cls,
        session: Session,
        *,
        user_id: str,
        user_text: str,
        now: datetime | None = None,
    ) -> list[UserPrivateMemory]:
        text_val = user_text.strip()
        if not text_val:
            return []
        saved: list[UserPrivateMemory] = []
        for category, summary, triggers in _EXTRACTION_RULES:
            if any(token in text_val for token in triggers):
                record = cls.upsert_private_memory(
                    session,
                    user_id=user_id,
                    category=category,
                    summary=summary,
                    confidence=0.85,
                    now=now,
                )
                if record is not None:
                    saved.append(record)
        return saved

    @classmethod
    def format_l2_prompt_items(
        cls,
        session: Session,
        *,
        user_id: str,
        now: datetime | None = None,
    ) -> list[str]:
        rows = cls.list_private_memories(session, user_id=user_id, now=now)
        items: list[str] = []
        for row in rows[:8]:
            label = _CATEGORY_LABELS.get(row.category, "沟通偏好")
            items.append(f"[{label}] {row.summary}")
        return items

    @staticmethod
    def list_couple_timeline(
        session: Session,
        *,
        couple_id: str,
        now: datetime | None = None,
        limit: int = L3_TIMELINE_LIMIT,
    ) -> list[RelationshipEvaluation]:
        current_time = _as_utc(now or datetime.now(UTC))
        rows = session.scalars(
            select(RelationshipEvaluation)
            .where(
                RelationshipEvaluation.couple_id == couple_id,
                RelationshipEvaluation.expires_at > current_time,
            )
            .order_by(
                RelationshipEvaluation.evaluated_at.desc(),
                RelationshipEvaluation.id.desc(),
            )
            .limit(max(1, min(limit, L3_TIMELINE_LIMIT)))
        ).all()
        return list(rows)

    @classmethod
    def format_l3_rolling_summary(
        cls,
        session: Session,
        *,
        couple_id: str,
        now: datetime | None = None,
    ) -> str | None:
        rows = cls.list_couple_timeline(session, couple_id=couple_id, now=now, limit=3)
        if not rows:
            return None
        lines = [
            f"[{row.state}] "
            + sanitize_summary(
                row.rolling_summary.strip()[:120],
                fallback="近期授权沟通整体平稳，双方保持了双向互动。",
            )
            for row in reversed(rows)
            if row.rolling_summary.strip()
        ]
        if not lines:
            return None
        return "\n".join(lines)[:320]
