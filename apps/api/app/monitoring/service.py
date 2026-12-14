from __future__ import annotations

import json
import logging
import threading
from collections.abc import Callable
from datetime import UTC, datetime, timedelta
from uuid import uuid4

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.ai.harness import MaMaiHarness
from app.ai.memory import L3_RETENTION_TTL, MemoryManager
from app.ai.skills import SAFETY_SUPPORT_MESSAGE
from app.ai.verifier import sanitize_summary
from app.errors import APIError
from app.models import (
    AssistantEpisode,
    AssistantMessage,
    ConflictAnalysis,
    Couple,
    CoupleMember,
    Message,
    RelationshipEvaluation,
    UnderstandingFeedback,
)
from app.monitoring.schemas import (
    ConflictAnalysisBody,
    ConflictAnalysisListResponse,
    ConflictAnalysisResponse,
    RelationshipEvaluationListResponse,
    RelationshipEvaluationResponse,
)
from app.monitoring.sentinel import (
    EVIDENCE_WINDOW,
    EvidenceWindow,
    as_utc,
    compute_evidence_window,
    evaluate_window_sentinel,
    should_emit_state_card,
    verify_safety_event,
)
from app.realtime.broker import CoupleEventBroker

logger = logging.getLogger(__name__)
_MAX_WINDOW_MESSAGES = 1000
_couple_locks: dict[str, threading.Lock] = {}
_couple_locks_guard = threading.Lock()


def _couple_lock(couple_id: str) -> threading.Lock:
    with _couple_locks_guard:
        return _couple_locks.setdefault(couple_id, threading.Lock())


_STATE_LABELS = {
    "warning": "留意",
    "conflict": "摩擦",
    "high_risk": "高风险",
}


class MonitoringService:
    """Orchestrates authorized Sentinel, private state cards, and L2 conflict analysis."""

    def __init__(
        self,
        session: Session,
        harness: MaMaiHarness,
        *,
        clock: Callable[[], datetime] | None = None,
    ) -> None:
        self.session = session
        self.harness = harness
        self.clock = clock or (lambda: datetime.now(UTC))

    def on_authorized_message_saved(
        self,
        message_id: str,
        *,
        broker: CoupleEventBroker | None = None,
    ) -> RelationshipEvaluation | None:
        message = self.session.get(Message, message_id)
        if message is None:
            return None
        lock = _couple_lock(message.couple_id)
        if not lock.acquire(blocking=False):
            logger.info(
                "monitoring evaluation skipped: couple %s already evaluating",
                message.couple_id,
            )
            return None
        try:
            return self._on_authorized_message_saved_locked(message_id, broker=broker)
        finally:
            lock.release()

    def _on_authorized_message_saved_locked(
        self,
        message_id: str,
        *,
        broker: CoupleEventBroker | None = None,
    ) -> RelationshipEvaluation | None:
        message = self.session.get(Message, message_id)
        if message is None or message.recalled_at is not None:
            return None

        couple = self.session.get(Couple, message.couple_id)
        if couple is None or couple.unlinked_at is not None:
            return None

        members = self.session.scalars(
            select(CoupleMember)
            .where(CoupleMember.couple_id == couple.id)
            .order_by(CoupleMember.user_id.asc())
        ).all()
        if len(members) != 2:
            return None
        if any(member.monitoring_consent_at is None for member in members):
            return None

        active_since = max(
            as_utc(member.monitoring_consent_at)
            for member in members
            if member.monitoring_consent_at is not None
        )
        if as_utc(message.created_at) < active_since:
            return None

        now = as_utc(self.clock())

        # Stage L0 / L0.5: Safety fast-path (ADR-0003) bypasses 5-round cadence
        # privately, covering text plus any already-persisted transcript/caption.
        meta = message.message_metadata
        combined = "\n".join(
            part
            for part in (
                message.content,
                str(meta.get("transcript") or ""),
                str(meta.get("caption") or ""),
            )
            if part.strip()
        )
        if verify_safety_event(combined, router=self.harness.router):
            self._append_safety_card_once(message=message, now=now)
            self.session.commit()
            return None

        recent_evaluations = MemoryManager.list_couple_timeline(
            self.session,
            couple_id=couple.id,
            now=now,
            limit=10,
        )
        last_consumed_at = (
            max(as_utc(ev.window_end_at) for ev in recent_evaluations)
            if recent_evaluations
            else None
        )
        if last_consumed_at is not None and as_utc(message.created_at) <= last_consumed_at:
            return None  # already consumed by a prior evaluation; no re-publish
        window = self._compute_couple_window(
            couple_id=couple.id,
            member_a_id=members[0].user_id,
            member_b_id=members[1].user_id,
            active_since=active_since,
            last_consumed_at=last_consumed_at,
            now=now,
        )
        if not window.sufficient or window.window_start_at is None or window.window_end_at is None:
            return None

        feedbacks = (
            self.session.scalars(
                select(UnderstandingFeedback).where(
                    UnderstandingFeedback.message_id.in_(window.eligible_message_ids)
                )
            ).all()
            if window.eligible_message_ids
            else []
        )
        l3_summary = MemoryManager.format_l3_rolling_summary(
            self.session,
            couple_id=couple.id,
            now=now,
        )

        sentinel_result = evaluate_window_sentinel(
            window.transcript_lines,
            previous_summary=l3_summary,
            understanding_feedbacks=[item.state for item in feedbacks],
            router=self.harness.router,
        )
        notify = should_emit_state_card(
            sentinel_result,
            recent_evaluations=recent_evaluations,
            now=now,
        )

        evaluation = RelationshipEvaluation(
            id=str(uuid4()),
            couple_id=couple.id,
            state=sentinel_result.state,
            confidence=sentinel_result.confidence,
            signals=sentinel_result.signals,
            rolling_summary=sanitize_summary(
                sentinel_result.rolling_summary,
                fallback="近期授权沟通整体平稳，双方保持了双向互动。",
            ),
            should_notify=notify,
            notified_at=now if notify else None,
            window_start_at=window.window_start_at,
            window_end_at=window.window_end_at,
            rounds_analyzed=window.effective_rounds,
            evaluated_at=now,
            expires_at=now + L3_RETENTION_TTL,
        )
        self.session.add(evaluation)
        self.session.flush()

        if notify:
            label = _STATE_LABELS.get(evaluation.state, "留意")
            signals_text = "、".join(evaluation.signals[:3]) or "互动节奏波动"
            card_text = (
                f"麦麦留意到近几轮对话出现了一些沟通张力（状态：{label}"
                f" · 信号：{signals_text}）。\n"
                "这不代表任何好坏打分；如果你希望梳理双方视角和可参考起手句，"
                "可以点下方按钮让我仅为你私密整理。"
            )
            for member in members:
                self._append_system_card(
                    user_id=member.user_id,
                    content=card_text,
                    metadata={
                        "card_type": "relationship_state",
                        "evaluation_id": evaluation.id,
                        "state": evaluation.state,
                        "signals": evaluation.signals,
                        "skill_used": "sentinel-eval",
                    },
                    now=now,
                )

        self.session.commit()

        if notify and broker is not None:
            broker.publish(
                couple.id,
                {
                    "type": "relationship.state_card",
                    "data": {
                        "evaluation_id": evaluation.id,
                        "state": evaluation.state,
                        "signals": evaluation.signals,
                        "summary": evaluation.rolling_summary,
                        "evaluated_at": now.isoformat(),
                    },
                },
            )
        return evaluation

    def on_multimodal_metadata_persisted(
        self,
        message_id: str,
        *,
        text: str,
        source: str,
    ) -> bool:
        """Re-run the Safety Event gate when lazy transcription or image
        captioning first persists metadata (ADR-0020).

        Only under mutual Agent Monitoring Consent and only for messages
        created after consent activated; Private Vent never reaches here.
        Returns True when a private safety card was appended (deduped per
        source message).
        """
        if source not in {"transcript", "caption"} or not text.strip():
            return False
        message = self.session.get(Message, message_id)
        if message is None or message.recalled_at is not None:
            return False
        couple = self.session.get(Couple, message.couple_id)
        if couple is None or couple.unlinked_at is not None:
            return False
        members = self.session.scalars(
            select(CoupleMember).where(CoupleMember.couple_id == couple.id)
        ).all()
        if len(members) != 2 or any(m.monitoring_consent_at is None for m in members):
            return False
        active_since = max(
            as_utc(m.monitoring_consent_at) for m in members if m.monitoring_consent_at is not None
        )
        if as_utc(message.created_at) < active_since:
            return False
        if not verify_safety_event(text, router=self.harness.router):
            return False
        appended = self._append_safety_card_once(message=message, now=as_utc(self.clock()))
        if appended:
            self.session.commit()
        return appended

    def _append_safety_card_once(self, *, message: Message, now: datetime) -> bool:
        marker = f'"source_message_id":"{message.id}"'
        existing = self.session.scalar(
            select(AssistantMessage.id).where(
                AssistantMessage.user_id == message.sender_id,
                AssistantMessage.role == "system_card",
                AssistantMessage.metadata_json.contains(marker),
            )
        )
        if existing is not None:
            return False
        self._append_system_card(
            user_id=message.sender_id,
            content=SAFETY_SUPPORT_MESSAGE,
            metadata={
                "card_type": "safety_support",
                "skill_used": "safety-support",
                "safety_triggered": True,
                "source_message_id": message.id,
            },
            now=now,
        )
        return True

    def list_evaluations(
        self, *, user_id: str, limit: int = 50
    ) -> RelationshipEvaluationListResponse:
        couple, _ = self._require_active_couple(user_id=user_id)
        rows = MemoryManager.list_couple_timeline(
            self.session,
            couple_id=couple.id,
            now=self.clock(),
            limit=max(1, min(limit, 100)),
        )
        return RelationshipEvaluationListResponse(
            items=[
                RelationshipEvaluationResponse(
                    id=row.id,
                    state=row.state,
                    confidence=row.confidence,
                    signals=list(row.signals or []),
                    rolling_summary=row.rolling_summary,
                    should_notify=row.should_notify,
                    notified_at=row.notified_at,
                    window_start_at=row.window_start_at,
                    window_end_at=row.window_end_at,
                    rounds_analyzed=row.rounds_analyzed,
                    evaluated_at=row.evaluated_at,
                )
                for row in rows
            ]
        )

    def request_conflict_analysis(
        self,
        *,
        user_id: str,
        evaluation_id: str | None = None,
    ) -> ConflictAnalysisResponse:
        couple, members = self._require_active_couple(user_id=user_id)
        # B4: conflict analysis reads the couple's shared history, so it
        # requires the same mutual Agent Monitoring Consent as the main
        # monitoring path. No consent -> no analysis record at all.
        if any(member.monitoring_consent_at is None for member in members):
            raise APIError(
                403,
                "monitoring_consent_required",
                "Mutual monitoring consent is required for conflict analysis",
            )
        now = as_utc(self.clock())

        target_eval: RelationshipEvaluation | None = None
        if evaluation_id:
            target_eval = self.session.scalar(
                select(RelationshipEvaluation).where(
                    RelationshipEvaluation.id == evaluation_id,
                    RelationshipEvaluation.couple_id == couple.id,
                    RelationshipEvaluation.expires_at > now,
                )
            )
            if target_eval is None:
                raise APIError(404, "evaluation_not_found", "Relationship evaluation not found")

        active_since = max(
            as_utc(member.monitoring_consent_at)
            for member in members
            if member.monitoring_consent_at is not None
        )
        window = self._compute_couple_window(
            couple_id=couple.id,
            member_a_id=members[0].user_id,
            member_b_id=members[1].user_id,
            active_since=target_eval.window_start_at if target_eval else active_since,
            last_consumed_at=None,
            now=target_eval.window_end_at if target_eval else now,
        )

        if not window.sufficient and target_eval is None:
            record = ConflictAnalysis(
                id=str(uuid4()),
                couple_id=couple.id,
                requester_user_id=user_id,
                evaluation_id=None,
                sufficient_evidence=False,
                evidence_gap_reason=window.gap_reason,
                analysis_payload=None,
                created_at=now,
                expires_at=now + L3_RETENTION_TTL,
            )
            self.session.add(record)
            self.session.commit()
            return self._to_analysis_response(record)

        l3_summary = MemoryManager.format_l3_rolling_summary(
            self.session,
            couple_id=couple.id,
            now=now,
        )
        requester_memories = MemoryManager.format_l2_prompt_items(
            self.session,
            user_id=user_id,
            now=now,
        )
        window_text = (
            "\n".join(window.transcript_lines)
            if window.transcript_lines
            else (target_eval.rolling_summary if target_eval else "")
        )
        body = self.harness.generate_conflict_analysis(
            authorized_window_text=window_text,
            l3_rolling_summary=l3_summary,
            requester_memory_items=requester_memories,
            _trace_user_id=user_id,
        )

        record = ConflictAnalysis(
            id=str(uuid4()),
            couple_id=couple.id,
            requester_user_id=user_id,
            evaluation_id=target_eval.id if target_eval else None,
            sufficient_evidence=True,
            evidence_gap_reason=None,
            analysis_payload=body.model_dump(),
            created_at=now,
            expires_at=now + L3_RETENTION_TTL,
        )
        self.session.add(record)
        self.session.commit()
        return self._to_analysis_response(record)

    def list_conflict_analyses(
        self, *, user_id: str, limit: int = 20
    ) -> ConflictAnalysisListResponse:
        couple, _ = self._require_active_couple(user_id=user_id)
        now = as_utc(self.clock())
        rows = self.session.scalars(
            select(ConflictAnalysis)
            .where(
                ConflictAnalysis.couple_id == couple.id,
                ConflictAnalysis.requester_user_id == user_id,
                ConflictAnalysis.expires_at > now,
            )
            .order_by(ConflictAnalysis.created_at.desc(), ConflictAnalysis.id.desc())
            .limit(max(1, min(limit, 100)))
        ).all()
        return ConflictAnalysisListResponse(items=[self._to_analysis_response(r) for r in rows])

    def get_conflict_analysis(self, *, user_id: str, analysis_id: str) -> ConflictAnalysisResponse:
        couple, _ = self._require_active_couple(user_id=user_id)
        now = as_utc(self.clock())
        row = self.session.scalar(
            select(ConflictAnalysis).where(
                ConflictAnalysis.id == analysis_id,
                ConflictAnalysis.couple_id == couple.id,
                ConflictAnalysis.requester_user_id == user_id,
                ConflictAnalysis.expires_at > now,
            )
        )
        if row is None:
            raise APIError(404, "conflict_analysis_not_found", "Conflict analysis not found")
        return self._to_analysis_response(row)

    def _require_active_couple(self, *, user_id: str) -> tuple[Couple, list[CoupleMember]]:
        membership = self.session.get(CoupleMember, user_id)
        if membership is None:
            raise APIError(404, "couple_not_found", "No active Couple was found")
        couple = self.session.get(Couple, membership.couple_id)
        if couple is None or couple.unlinked_at is not None:
            raise APIError(404, "couple_not_found", "No active Couple was found")
        members = self.session.scalars(
            select(CoupleMember)
            .where(CoupleMember.couple_id == couple.id)
            .order_by(CoupleMember.user_id.asc())
        ).all()
        if len(members) != 2:
            raise APIError(404, "couple_not_found", "No active Couple was found")
        return couple, list(members)

    def _compute_couple_window(
        self,
        *,
        couple_id: str,
        member_a_id: str,
        member_b_id: str,
        active_since: datetime,
        last_consumed_at: datetime | None,
        now: datetime,
    ) -> EvidenceWindow:
        # Incremental window: never load full history. Sentinel only looks
        # at max(active_since, now-7d) and strictly after last_consumed_at.
        floor = max(as_utc(active_since), as_utc(now) - EVIDENCE_WINDOW)
        if last_consumed_at is not None:
            floor = max(floor, as_utc(last_consumed_at))
        rows = self.session.scalars(
            select(Message)
            .where(
                Message.couple_id == couple_id,
                Message.recalled_at.is_(None),
                Message.created_at >= floor,
                Message.created_at <= as_utc(now) + timedelta(days=1),
            )
            .order_by(Message.created_at.desc(), Message.id.desc())
            .limit(_MAX_WINDOW_MESSAGES)
        ).all()
        messages = list(reversed(rows))
        return compute_evidence_window(
            messages,
            member_a_id=member_a_id,
            member_b_id=member_b_id,
            active_since=active_since,
            last_consumed_at=last_consumed_at,
            now=now,
        )

    def _append_system_card(
        self,
        *,
        user_id: str,
        content: str,
        metadata: dict,
        now: datetime,
    ) -> None:
        episode = self.session.scalar(
            select(AssistantEpisode)
            .where(
                AssistantEpisode.user_id == user_id,
                AssistantEpisode.status == "active",
            )
            .order_by(AssistantEpisode.created_at.desc(), AssistantEpisode.id.desc())
        )
        if episode is None:
            episode = AssistantEpisode(
                id=str(uuid4()),
                user_id=user_id,
                status="active",
                turn_count=0,
                created_at=now,
                updated_at=now,
            )
            self.session.add(episode)
            self.session.flush()

        card_msg = AssistantMessage(
            id=str(uuid4()),
            user_id=user_id,
            episode_id=episode.id,
            role="system_card",
            content=content,
            metadata_json=json.dumps(metadata, ensure_ascii=False, separators=(",", ":")),
            created_at=now,
        )
        self.session.add(card_msg)
        episode.updated_at = now

    @staticmethod
    def _to_analysis_response(record: ConflictAnalysis) -> ConflictAnalysisResponse:
        parsed_body = (
            ConflictAnalysisBody.model_validate(record.analysis_payload)
            if record.analysis_payload is not None
            else None
        )
        return ConflictAnalysisResponse(
            id=record.id,
            evaluation_id=record.evaluation_id,
            sufficient_evidence=record.sufficient_evidence,
            evidence_gap_reason=record.evidence_gap_reason,
            analysis=parsed_body,
            created_at=record.created_at,
            expires_at=record.expires_at,
        )
