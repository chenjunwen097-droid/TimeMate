from __future__ import annotations

import re
from collections.abc import Sequence
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta

from app.ai.context import build_messages
from app.ai.providers import AIProviderRouter
from app.ai.verifier import (
    VerificationFailedError,
    contains_safety_risk,
    run_verified_json,
    validate_safe_output,
)
from app.models.message import Message
from app.models.monitoring import RelationshipEvaluation
from app.monitoring.schemas import SentinelEvaluation

EVIDENCE_WINDOW = timedelta(days=7)
MIN_EFFECTIVE_ROUNDS = 5
MIN_PARTNER_ANALYZABLE = 2
MIN_SUBSTANTIVE = 3
WARNING_COOLDOWN = timedelta(hours=12)
CONFLICT_COOLDOWN = timedelta(hours=6)
WARNING_CONFIDENCE_THRESHOLD = 0.72

_FILLER_TOKENS = frozenset(
    {
        "嗯",
        "嗯嗯",
        "好",
        "好的",
        "好哒",
        "嗯好",
        "哦",
        "噢",
        "哈哈",
        "哈哈哈",
        "哈哈哈哈",
        "晚安",
        "早安",
        "收到",
        "收到啦",
        "ok",
        "okay",
        "行",
        "可以",
        "知道了",
        "拜拜",
        "88",
        "1",
    }
)
_PUNCT_STRIP_RE = re.compile(r"[\s~～。！!?.？，,、…·]+")

_TENSION_CUES = (
    "算了",
    "随便你",
    "随便吧",
    "不用管我",
    "烦不烦",
    "别问了",
    "没意思",
    "受够了",
    "一直不回",
    "怎么不回",
    "总是这样",
    "敷衍",
    "失望",
    "委屈",
    "懒得说",
    "冷暴力",
    "静一静",
    "不想聊",
)

_STATUS_LABELS = {
    "available": "现在可以聊",
    "cool_down": "需要缓一缓",
    "unavailable": "暂时不方便回复",
    "reply_by": "会在指定时间回复",
}

_FEEDBACK_LABELS = {
    "understood": "已理解",
    "need_clarification": "需要澄清",
    "need_more_time": "需要更多时间",
    "needs_clarification": "需要澄清",
    "needs_more_time": "需要更多时间",
}


def as_utc(value: datetime) -> datetime:
    if value.tzinfo is None:
        return value.replace(tzinfo=UTC)
    return value.astimezone(UTC)


def is_analyzable_contribution(message: Message) -> bool:
    if message.recalled_at is not None:
        return False
    if message.message_type == "text":
        return bool(message.content.strip())
    if message.message_type in {"capsule", "voice", "image", "video"}:
        meta = message.message_metadata
        return bool(message.content.strip() or meta.get("transcript") or meta.get("caption"))
    return False


def is_substantive_contribution(message: Message) -> bool:
    if not is_analyzable_contribution(message):
        return False
    meta = message.message_metadata
    raw = (
        message.content.strip()
        or str(meta.get("transcript") or "").strip()
        or str(meta.get("caption") or "").strip()
    )
    cleaned = _PUNCT_STRIP_RE.sub("", raw)
    if not cleaned:
        return False
    if cleaned.lower() in _FILLER_TOKENS:
        return False
    return len(cleaned) >= 3


@dataclass(frozen=True)
class EvidenceWindow:
    sufficient: bool
    effective_rounds: int
    member_a_analyzable: int
    member_b_analyzable: int
    total_substantive: int
    window_start_at: datetime | None
    window_end_at: datetime | None
    transcript_lines: list[str]
    eligible_message_ids: list[str]
    gap_reason: str | None = None


def compute_evidence_window(
    messages: Sequence[Message],
    *,
    member_a_id: str,
    member_b_id: str,
    active_since: datetime,
    last_consumed_at: datetime | None,
    now: datetime,
) -> EvidenceWindow:
    current_time = as_utc(now)
    rolling_start = current_time - EVIDENCE_WINDOW
    floor_time = max(as_utc(active_since), rolling_start)
    consumed_cutoff = as_utc(last_consumed_at) if last_consumed_at is not None else None

    eligible: list[Message] = []
    for msg in sorted(messages, key=lambda item: (as_utc(item.created_at), item.id)):
        msg_time = as_utc(msg.created_at)
        if msg_time < floor_time:
            continue
        if consumed_cutoff is not None and msg_time <= consumed_cutoff:
            continue
        if not is_analyzable_contribution(msg):
            continue
        eligible.append(msg)

    if not eligible:
        return EvidenceWindow(
            sufficient=False,
            effective_rounds=0,
            member_a_analyzable=0,
            member_b_analyzable=0,
            total_substantive=0,
            window_start_at=None,
            window_end_at=None,
            transcript_lines=[],
            eligible_message_ids=[],
            gap_reason="开启授权守护后7天内暂无足够双向对话，尚不能给出双方沟通梳理。",
        )

    member_a_count = 0
    member_b_count = 0
    substantive_count = 0
    collapsed_turns: list[tuple[str, list[str]]] = []

    for msg in eligible:
        if msg.sender_id == member_a_id:
            member_a_count += 1
        elif msg.sender_id == member_b_id:
            member_b_count += 1
        if is_substantive_contribution(msg):
            substantive_count += 1

        meta = msg.message_metadata
        snippet = (
            msg.content.strip()
            or str(meta.get("transcript") or "").strip()
            or str(meta.get("caption") or "").strip()
        )[:180]
        if collapsed_turns and collapsed_turns[-1][0] == msg.sender_id:
            collapsed_turns[-1][1].append(snippet)
        else:
            collapsed_turns.append((msg.sender_id, [snippet]))

    effective_rounds = len(collapsed_turns) // 2 if (member_a_count and member_b_count) else 0
    sufficient = (
        effective_rounds >= MIN_EFFECTIVE_ROUNDS
        and member_a_count >= MIN_PARTNER_ANALYZABLE
        and member_b_count >= MIN_PARTNER_ANALYZABLE
        and substantive_count >= MIN_SUBSTANTIVE
    )

    gap_parts: list[str] = []
    if effective_rounds < MIN_EFFECTIVE_ROUNDS:
        gap_parts.append(f"有效双向轮次 {effective_rounds}/{MIN_EFFECTIVE_ROUNDS}")
    if member_a_count < MIN_PARTNER_ANALYZABLE or member_b_count < MIN_PARTNER_ANALYZABLE:
        gap_parts.append("双方各自至少需要 2 条可分析消息")
    if substantive_count < MIN_SUBSTANTIVE:
        gap_parts.append(f"实质性表达 {substantive_count}/{MIN_SUBSTANTIVE}")

    transcript_lines = [
        f"{'伴侣A' if sender == member_a_id else '伴侣B'}：{'；'.join(parts)[:240]}"
        for sender, parts in collapsed_turns[-14:]
    ]

    return EvidenceWindow(
        sufficient=sufficient,
        effective_rounds=effective_rounds,
        member_a_analyzable=member_a_count,
        member_b_analyzable=member_b_count,
        total_substantive=substantive_count,
        window_start_at=as_utc(eligible[0].created_at),
        window_end_at=as_utc(eligible[-1].created_at),
        transcript_lines=transcript_lines,
        eligible_message_ids=[msg.id for msg in eligible],
        gap_reason=(
            f"当前7天内授权对话证据尚不足以生成双视角分析（{'，'.join(gap_parts)}），"
            "麦麦不会凭单方片段臆测结论。"
            if not sufficient
            else None
        ),
    )


def verify_safety_event(text: str, *, router: AIProviderRouter | None = None) -> bool:
    """L0 deterministic regex gate + optional L0.5 fast_async false-positive disambiguation."""
    if not contains_safety_risk(text):
        return False
    if router is None or not router.has_live_provider:
        return True

    messages = [
        {
            "role": "system",
            "content": (
                "你是安全风险复核器。判断用户消息是否包含真实的自伤、自杀、暴力、家暴或人身危险，"
                "还是纯粹的日常夸张口头禅（例如“加班累死了”“气死我了”）。"
                "若存在真实伤害风险，仅回复 RISK；若确认只是日常夸张修辞，仅回复 HYPERBOLE。"
            ),
        },
        {"role": "user", "content": text.strip()[:600]},
    ]
    try:
        res = router.chat("fast_async", messages, temperature=0.0, max_tokens=16)
        upper = res.content.strip().upper()
        if "HYPERBOLE" in upper and "RISK" not in upper:
            return False
    except Exception:
        return True
    return True


def evaluate_window_sentinel(
    window_lines: Sequence[str],
    *,
    previous_summary: str | None = None,
    partner_statuses: Sequence[str] = (),
    understanding_feedbacks: Sequence[str] = (),
    router: AIProviderRouter | None = None,
) -> SentinelEvaluation:
    if router is not None and router.has_live_provider:
        context_lines: list[str] = []
        if partner_statuses:
            readable_statuses = [
                _STATUS_LABELS.get(kind, kind) for kind in partner_statuses if kind
            ]
            context_lines.append(f"当前伴侣沟通状态卡：{'、'.join(readable_statuses)}")
        if understanding_feedbacks:
            readable_fb = [_FEEDBACK_LABELS.get(fb, fb) for fb in understanding_feedbacks if fb]
            context_lines.append(f"近期理解反馈标记：{'、'.join(readable_fb)}")
        context_lines.append("授权对话窗口：\n" + "\n".join(window_lines))

        messages = build_messages(
            "sentinel-eval",
            episode_summary=previous_summary,
            selected_context="\n".join(context_lines),
            user_input="请评估本段授权沟通状态。",
        )
        try:
            evaluated = run_verified_json(
                router,
                "fast_async",
                messages,
                SentinelEvaluation,
                max_repairs=1,
            )
            if not validate_safe_output(evaluated):
                return evaluated
        except (VerificationFailedError, Exception):
            pass

    return _deterministic_sentinel_eval(
        window_lines,
        partner_statuses=partner_statuses,
        understanding_feedbacks=understanding_feedbacks,
    )


def _deterministic_sentinel_eval(
    window_lines: Sequence[str],
    *,
    partner_statuses: Sequence[str] = (),
    understanding_feedbacks: Sequence[str] = (),
) -> SentinelEvaluation:
    joined = "\n".join(window_lines)
    tension_hits = sum(joined.count(cue) for cue in _TENSION_CUES)
    has_protective_status = any(
        kind in {"unavailable", "reply_by", "cool_down"} for kind in partner_statuses
    )
    has_clarification_need = any(
        fb in {"need_clarification", "need_more_time", "needs_clarification", "needs_more_time"}
        for fb in understanding_feedbacks
    )

    signals: list[str] = []
    if has_protective_status:
        signals.append("伴侣状态卡已说明当前回复节奏")
    if has_clarification_need:
        signals.append("消息收到需要澄清或需要时间反馈")
    if tension_hits > 0:
        signals.append("对话中出现回避或情绪紧绷措辞")

    if has_protective_status and not has_clarification_need and tension_hits < 2:
        return SentinelEvaluation(
            state="normal",
            confidence=0.88,
            signals=signals or ["伴侣状态卡解释了回复节奏"],
            rolling_summary="近期对话节奏正常，状态卡已提前同步当前可用性，未见明显冲突升级。",
            should_notify=False,
        )

    if tension_hits >= 3 or (tension_hits >= 2 and has_clarification_need):
        return SentinelEvaluation(
            state="conflict",
            confidence=0.84,
            signals=signals or ["连续出现对撞与冷处理信号"],
            rolling_summary="近期对话出现较多情绪防御与沟通卡顿信号，建议先各自降温再温和核实。",
            should_notify=True,
        )

    if tension_hits >= 2 or (tension_hits >= 1 and has_clarification_need):
        return SentinelEvaluation(
            state="warning",
            confidence=0.78,
            signals=signals or ["沟通节奏出现轻微紧张信号"],
            rolling_summary="近期沟通出现些许不明确或小委屈信号，可留意彼此回复节奏与期待差。",
            should_notify=True,
        )

    return SentinelEvaluation(
        state="normal",
        confidence=0.85,
        signals=signals or ["沟通节奏平稳"],
        rolling_summary="近期授权沟通整体平稳，双方保持了双向互动。",
        should_notify=False,
    )


def should_emit_state_card(
    evaluation: SentinelEvaluation,
    *,
    recent_evaluations: Sequence[RelationshipEvaluation],
    now: datetime,
) -> bool:
    if evaluation.state == "normal":
        return False

    current_time = as_utc(now)
    if evaluation.state == "warning":
        consecutive_warning = (
            len(recent_evaluations) > 0 and recent_evaluations[0].state == "warning"
        )
        confidence_ok = evaluation.confidence >= WARNING_CONFIDENCE_THRESHOLD or consecutive_warning
        if not confidence_ok:
            return False
        recent_push = any(
            ev.notified_at is not None
            and (current_time - as_utc(ev.notified_at)) < WARNING_COOLDOWN
            for ev in recent_evaluations
        )
        return not recent_push

    recent_high_push = any(
        ev.notified_at is not None
        and ev.state in {"conflict", "high_risk"}
        and (current_time - as_utc(ev.notified_at)) < CONFLICT_COOLDOWN
        for ev in recent_evaluations
    )
    return not recent_high_push
