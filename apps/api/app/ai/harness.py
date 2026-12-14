from __future__ import annotations

import json
import logging
import re
from collections.abc import Iterator, Sequence
from dataclasses import dataclass, field
from typing import Any, Literal

from pydantic import BaseModel, Field, ValidationError

from app.ai.context import build_messages
from app.ai.providers import AICallError, AIProviderRouter
from app.ai.rag import KnowledgeRetriever, RetrievedKnowledgeCard
from app.ai.schemas import (
    BilateralTranslateResponse,
    MaMaiDraftCard,
    MaMaiQuestionBlock,
    MaMaiTableBlock,
)
from app.ai.skills import SAFETY_SUPPORT_MESSAGE
from app.ai.verifier import (
    VerificationFailedError,
    contains_safety_risk,
    run_verified_json,
    sanitize_chat_text,
    sanitize_stream_sentence,
    sanitize_summary,
    validate_bilateral_relay_output,
    validate_safe_output,
)
from app.monitoring.schemas import ConflictAnalysisBody, ConflictPerspective
from app.providers.text_analysis import (
    LocalChineseResponseGuidanceProvider,
    LocalChineseTextAnalysisProvider,
    ResponseDraftCheck,
    ResponseGuidanceProvider,
    ResponseGuidanceResult,
    TextAnalysisProvider,
    TextAnalysisResult,
)
from app.settings import Settings
from app.trace.recorder import TraceRecorder, current_trace

_QUOTED_DRAFT_RE = re.compile(r"「([^」]{4,180})」")
_MAMAI_BLOCKS_RE = re.compile(
    r"<mamai_blocks>\s*(\{.*?\})\s*</mamai_blocks>",
    re.DOTALL | re.IGNORECASE,
)


logger = logging.getLogger(__name__)


class _MaMaiRichBlocksPayload(BaseModel):
    table: MaMaiTableBlock | None = None
    questions: list[MaMaiQuestionBlock] = Field(default_factory=list)
    draft_cards: list[MaMaiDraftCard] = Field(default_factory=list)


BilateralValence = Literal["warm_or_neutral", "tense_or_hurt", "harsh_or_blaming"]


class _BilateralRelayPayload(BaseModel):
    valence: BilateralValence = "tense_or_hurt"
    emotion_detected: str = Field(min_length=2, max_length=120)
    gentle_draft: str = Field(min_length=4, max_length=300)
    empathy_draft: str = Field(min_length=4, max_length=300)


DEFAULT_CHAT_PROMPTS: list[str] = [
    "刚聊得有点卡，帮我理一理",
    "有句话不知道怎么跟 TA 开口",
    "只是想找你聊聊今天的心情",
]

ANCHORED_CHAT_PROMPTS: list[str] = [
    "帮我听出 TA 可能的需要",
    "给我一句不带刺的回复",
    "我有点委屈，想先跟你吐槽",
]


@dataclass(frozen=True)
class MaMaiReplyResult:
    content: str
    skill: str
    provider: str
    suggested_draft: str | None = None
    quick_prompts: list[str] = field(default_factory=lambda: list(DEFAULT_CHAT_PROMPTS))
    safety_triggered: bool = False
    rag_card_ids: list[str] = field(default_factory=list)
    rag_film_used: bool = False
    table: MaMaiTableBlock | None = None
    questions: list[MaMaiQuestionBlock] = field(default_factory=list)
    draft_cards: list[MaMaiDraftCard] = field(default_factory=list)


class MaMaiHarness:
    """Unified Agent harness enforcing boundaries, routing, and deterministic verification."""

    def __init__(
        self,
        settings: Settings,
        *,
        router: AIProviderRouter | None = None,
        rag_retriever: KnowledgeRetriever | None = None,
        fallback_text_provider: TextAnalysisProvider | None = None,
        fallback_guidance_provider: ResponseGuidanceProvider | None = None,
        trace_recorder: TraceRecorder | None = None,
    ) -> None:
        self.settings = settings
        self.router = router or AIProviderRouter(settings)
        self.rag_retriever = rag_retriever
        self.fallback_text_provider = fallback_text_provider or LocalChineseTextAnalysisProvider()
        self.trace_recorder = trace_recorder or TraceRecorder(enabled=settings.trace_enabled)
        self.fallback_guidance_provider = (
            fallback_guidance_provider or LocalChineseResponseGuidanceProvider()
        )

    def retrieve_rag_cards(
        self,
        *,
        skill: str,
        query_text: str,
        allow_film: bool = True,
    ) -> list[RetrievedKnowledgeCard]:
        if self.rag_retriever is None or not query_text.strip():
            return []
        try:
            cards = self.rag_retriever.retrieve(
                skill=skill,
                query_text=query_text,
                allow_film=allow_film,
            )
            ctx = current_trace()
            if ctx is not None:
                ctx.set_rag_cards(
                    [{"id": c.id, "category": c.category, "rrf_score": c.rrf_score} for c in cards]
                )
                ctx.record_span(
                    kind="rag",
                    name=f"retrieve:{skill}",
                    status="ok",
                    detail={"card_ids": [c.id for c in cards]},
                )
            return cards
        except Exception:
            logger.warning("AI harness fallback (降级)", exc_info=True)
            return []

    # -- Trace wrappers (benchmark layer 2). Private Vent intentionally absent.
    def reply_mamai_chat(self, **kwargs: Any) -> MaMaiReplyResult:
        with self.trace_recorder.trace(
            scene_type="mamai_chat",
            skill="mamai-chat",
            input_text=kwargs.get("user_input"),
            user_id=kwargs.pop("_trace_user_id", None),
        ) as ctx:
            result = self._reply_mamai_chat_impl(**kwargs)
            if ctx is not None:
                ctx.set_output(
                    result.content,
                    provider=result.provider,
                    degraded=result.provider.startswith("local") or "fallback" in result.provider,
                    safety_triggered=result.safety_triggered,
                )
                if result.rag_card_ids and not ctx.rag_cards:
                    ctx.set_rag_cards([{"id": cid} for cid in result.rag_card_ids])
                ctx.structured_output = {
                    "has_table": result.table is not None,
                    "questions": len(result.questions),
                    "draft_cards": len(result.draft_cards),
                }
            return result

    def stream_mamai_chat(self, **kwargs: Any) -> tuple[str, Iterator[str]]:
        recorder = self.trace_recorder

        def _gen() -> Iterator[str]:
            with recorder.trace(
                scene_type="mamai_chat_stream",
                skill="mamai-chat",
                input_text=kwargs.get("user_input"),
                user_id=kwargs.pop("_trace_user_id", None),
            ) as ctx:
                skill, chunks = self._stream_mamai_chat_impl(**kwargs)
                collected: list[str] = []
                for chunk in chunks:
                    collected.append(chunk)
                    yield chunk
                if ctx is not None:
                    ctx.set_output(
                        "".join(collected),
                        provider=skill,
                        safety_triggered=(skill == "safety-support"),
                    )

        # Skill is known only after impl starts; peek via safety check parity:
        # callers use the returned skill for persistence, so resolve eagerly
        # for the deterministic paths and default otherwise.
        skill_name = (
            "safety-support"
            if contains_safety_risk(kwargs.get("user_input") or "")
            else "mamai-chat"
        )
        return skill_name, _gen()

    def translate_bilateral_message(
        self, raw_text: str, **kwargs: Any
    ) -> BilateralTranslateResponse:
        with self.trace_recorder.trace(
            scene_type="bilateral_relay",
            skill="bilateral-relay",
            input_text=raw_text,
            user_id=kwargs.pop("_trace_user_id", None),
        ) as ctx:
            result = self._translate_bilateral_message_impl(raw_text, **kwargs)
            if ctx is not None:
                ctx.set_output(result.gentle_draft)
                ctx.structured_output = {"valence": getattr(result, "valence", None)}
            return result

    def generate_conflict_analysis(self, **kwargs: Any) -> ConflictAnalysisBody:
        with self.trace_recorder.trace(
            scene_type="conflict_mediation",
            skill="conflict-mediation",
            input_text=kwargs.get("authorized_window_text"),
            user_id=kwargs.pop("_trace_user_id", None),
        ) as ctx:
            result = self._generate_conflict_analysis_impl(**kwargs)
            if ctx is not None:
                ctx.set_output(getattr(result, "summary", None) or str(result)[:500])
                ctx.add_relationship_event({"type": "conflict_analysis"})
            return result

    def build_response_guidance(self, received_text: str, **kwargs: Any) -> ResponseGuidanceResult:
        with self.trace_recorder.trace(
            scene_type="response_guidance",
            skill="response-guidance",
            input_text=received_text,
        ) as ctx:
            result = self._build_response_guidance_impl(received_text, **kwargs)
            if ctx is not None:
                drafts = getattr(result, "drafts", None)
                ctx.set_output(str(drafts)[:1000] if drafts else None)
            return result

    def analyze_private_vent(self, text: str) -> TextAnalysisResult:
        if not self.router.has_live_provider:
            return self.fallback_text_provider.analyze(text)

        cards = self.retrieve_rag_cards(
            skill="private-vent-reflection",
            query_text=text,
            allow_film=False,
        )
        messages = build_messages(
            "private-vent-reflection",
            rag_cards=[card.prompt_text for card in cards],
            user_input=text,
        )

        def _force_original(payload: dict[str, Any]) -> dict[str, Any]:
            drafts = payload.get("drafts")
            if isinstance(drafts, dict):
                drafts["original"] = text
            return payload

        try:
            return run_verified_json(
                self.router,
                "primary",
                messages,
                TextAnalysisResult,
                pre_validate=_force_original,
                skip_guard_keys={"original"},
                max_repairs=1,
            )
        except (AICallError, VerificationFailedError, Exception):
            logger.warning("AI harness fallback (降级)", exc_info=True)
            return self.fallback_text_provider.analyze(text)

    def _build_response_guidance_impl(
        self,
        received_text: str,
        *,
        image_caption: str | None = None,
    ) -> ResponseGuidanceResult:
        if not self.router.has_live_provider:
            return self.fallback_guidance_provider.build_response_guidance(received_text)

        selected = received_text
        if image_caption:
            selected = f"{received_text}\n[图片客观画面描述：{image_caption}]"
        cards = self.retrieve_rag_cards(
            skill="response-guidance",
            query_text=selected,
            allow_film=False,
        )
        messages = build_messages(
            "response-guidance",
            rag_cards=[card.prompt_text for card in cards],
            selected_context=selected,
        )

        try:
            return run_verified_json(
                self.router,
                "primary",
                messages,
                ResponseGuidanceResult,
                max_repairs=1,
            )
        except (AICallError, VerificationFailedError, Exception):
            logger.warning("AI harness fallback (降级)", exc_info=True)
            return self.fallback_guidance_provider.build_response_guidance(received_text)

    def check_response_draft(self, draft: str) -> ResponseDraftCheck:
        return self.fallback_guidance_provider.check_response_draft(draft)

    def _reply_mamai_chat_impl(
        self,
        *,
        user_input: str,
        episode_summary: str | None = None,
        memory_items: Sequence[str] = (),
        selected_context: str | None = None,
        recent_turns: Sequence[tuple[str, str]] = (),
        allow_film: bool = True,
        pre_retrieved_cards: Sequence[RetrievedKnowledgeCard] | None = None,
        vocal_emotion: str | None = None,
    ) -> MaMaiReplyResult:
        if contains_safety_risk(user_input):
            return MaMaiReplyResult(
                content=SAFETY_SUPPORT_MESSAGE,
                skill="safety-support",
                provider="deterministic-safety",
                suggested_draft=None,
                quick_prompts=["我现在身处安全的环境", "我想先深呼吸平复一下"],
                safety_triggered=True,
            )

        if not self.router.has_live_provider:
            return self._fallback_chat_reply(
                user_input=user_input,
                selected_context=selected_context,
                recent_turns=recent_turns,
            )

        cards = (
            list(pre_retrieved_cards)
            if pre_retrieved_cards is not None
            else self.retrieve_rag_cards(
                skill="mamai-chat",
                query_text=f"{selected_context or ''}\n{user_input}",
                allow_film=allow_film,
            )
        )
        messages = build_messages(
            "mamai-chat",
            episode_summary=episode_summary,
            memory_items=memory_items,
            rag_cards=[card.prompt_text for card in cards],
            selected_context=selected_context,
            recent_turns=recent_turns,
            user_input=user_input,
            vocal_emotion=vocal_emotion,
        )

        try:
            response = self.router.chat("primary", messages, temperature=0.75, max_tokens=950)
            cleaned_text, blocks = self._extract_and_validate_blocks(response.content)
            violations = validate_safe_output(cleaned_text)
            if violations:
                repair_messages = [
                    *messages,
                    {"role": "assistant", "content": cleaned_text},
                    {
                        "role": "user",
                        "content": (
                            f"刚才的回复触发了边界提醒：{'；'.join(violations)}"
                            "请立即改写为温柔、克制、不臆测对方恶意且无临床诊断词的新回复。"
                        ),
                    },
                ]
                repaired = self.router.chat(
                    "primary", repair_messages, temperature=0.4, max_tokens=950
                )
                cleaned_text, blocks = self._extract_and_validate_blocks(repaired.content)
                if validate_safe_output(cleaned_text):
                    return self._fallback_chat_reply(
                        user_input=user_input,
                        selected_context=selected_context,
                        recent_turns=recent_turns,
                    )
            suggested_draft = self._extract_suggested_draft(cleaned_text)
            draft_cards = list(blocks.draft_cards)
            if not draft_cards and suggested_draft:
                draft_cards = [MaMaiDraftCard(label="温和表达", text=suggested_draft)]
            elif not suggested_draft and draft_cards:
                suggested_draft = draft_cards[0].text
            return MaMaiReplyResult(
                content=cleaned_text,
                skill="mamai-chat",
                provider=f"{response.provider}:{response.model}",
                suggested_draft=suggested_draft,
                quick_prompts=self.suggest_prompts(has_anchor=bool(selected_context)),
                rag_card_ids=[card.id for card in cards],
                rag_film_used=any(card.category == "film" for card in cards),
                table=blocks.table,
                questions=list(blocks.questions),
                draft_cards=draft_cards,
            )
        except Exception:
            logger.warning("AI harness fallback (降级)", exc_info=True)
            return self._fallback_chat_reply(
                user_input=user_input,
                selected_context=selected_context,
                recent_turns=recent_turns,
            )

    def _stream_mamai_chat_impl(
        self,
        *,
        user_input: str,
        episode_summary: str | None = None,
        memory_items: Sequence[str] = (),
        selected_context: str | None = None,
        recent_turns: Sequence[tuple[str, str]] = (),
        allow_film: bool = True,
        pre_retrieved_cards: Sequence[RetrievedKnowledgeCard] | None = None,
        rich_blocks_out: dict[str, Any] | None = None,
        vocal_emotion: str | None = None,
    ) -> tuple[str, Iterator[str]]:
        if contains_safety_risk(user_input):
            return "safety-support", iter([SAFETY_SUPPORT_MESSAGE])

        if not self.router.has_live_provider:
            fallback = self._fallback_chat_reply(
                user_input=user_input,
                selected_context=selected_context,
                recent_turns=recent_turns,
            )
            if rich_blocks_out is not None:
                rich_blocks_out["reply_override"] = fallback
            return fallback.skill, iter([fallback.content])

        cards = (
            list(pre_retrieved_cards)
            if pre_retrieved_cards is not None
            else self.retrieve_rag_cards(
                skill="mamai-chat",
                query_text=f"{selected_context or ''}\n{user_input}",
                allow_film=allow_film,
            )
        )
        messages = build_messages(
            "mamai-chat",
            episode_summary=episode_summary,
            memory_items=memory_items,
            rag_cards=[card.prompt_text for card in cards],
            selected_context=selected_context,
            recent_turns=recent_turns,
            user_input=user_input,
            vocal_emotion=vocal_emotion,
        )

        def _generate() -> Iterator[str]:
            emitted_any = False
            buffer = ""
            blocks_buffer = ""
            in_blocks = False
            sentence_end_re = re.compile(r"[。！？\n.!?]")
            try:
                for chunk in self.router.stream_chat(
                    "primary", messages, temperature=0.75, max_tokens=950
                ):
                    if not chunk:
                        continue
                    if in_blocks:
                        blocks_buffer += chunk
                        continue
                    buffer += chunk
                    lower = buffer.lower()
                    block_idx = lower.find("<mamai_blocks>")
                    if block_idx != -1:
                        before = buffer[:block_idx]
                        blocks_buffer = buffer[block_idx:]
                        buffer = ""
                        in_blocks = True
                        if before:
                            safe = sanitize_stream_sentence(before)
                            if safe:
                                emitted_any = True
                                yield safe
                        continue

                    # Hold back any trailing '<...' that might be the prefix of '<mamai_blocks>'
                    tail_lt = buffer.rfind("<")
                    flushable = buffer if tail_lt == -1 else buffer[:tail_lt]
                    remainder = "" if tail_lt == -1 else buffer[tail_lt:]

                    while True:
                        match = sentence_end_re.search(flushable)
                        if not match:
                            break
                        cut = match.end()
                        sentence = flushable[:cut]
                        flushable = flushable[cut:]
                        safe = sanitize_stream_sentence(sentence)
                        if safe:
                            emitted_any = True
                            yield safe
                    buffer = flushable + remainder

                if not in_blocks and buffer:
                    safe = sanitize_stream_sentence(buffer)
                    if safe:
                        emitted_any = True
                        yield safe
                if blocks_buffer and rich_blocks_out is not None:
                    _, parsed_blocks = self._extract_and_validate_blocks(blocks_buffer)
                    rich_blocks_out["table"] = parsed_blocks.table
                    rich_blocks_out["questions"] = list(parsed_blocks.questions)
                    rich_blocks_out["draft_cards"] = list(parsed_blocks.draft_cards)
            except Exception:
                logger.warning("AI harness fallback (降级)", exc_info=True)
                if not emitted_any:
                    fallback = self._fallback_chat_reply(
                        user_input=user_input,
                        selected_context=selected_context,
                        recent_turns=recent_turns,
                    )
                    if rich_blocks_out is not None:
                        rich_blocks_out["reply_override"] = fallback
                    yield fallback.content
                    return
            if not emitted_any:
                fallback = self._fallback_chat_reply(
                    user_input=user_input,
                    selected_context=selected_context,
                    recent_turns=recent_turns,
                )
                if rich_blocks_out is not None:
                    rich_blocks_out["reply_override"] = fallback
                yield fallback.content

        return "mamai-chat", _generate()

    def compact_episode(
        self,
        turns: Sequence[tuple[str, str]],
        *,
        previous_summary: str | None = None,
    ) -> str:
        filtered = [(role, text.strip()) for role, text in turns if text.strip()]
        if not filtered:
            return (
                sanitize_summary((previous_summary or "").strip(), fallback="一段私密对话")
                if previous_summary and previous_summary.strip()
                else ""
            )
        user_snippets = [text[:60] for role, text in filtered if role == "user"]
        deterministic_fallback = (
            f"这段聊到了：{'；'.join(user_snippets[-2:])}"[:200]
            if user_snippets
            else sanitize_summary((previous_summary or "").strip(), fallback="一段私密对话")[:200]
        )

        if self.router.has_live_provider:
            transcript_lines = [
                f"{'用户' if role == 'user' else '麦麦'}：{text[:240]}"
                for role, text in filtered[-16:]
            ]
            prompt = "\n".join(transcript_lines)
            if previous_summary and previous_summary.strip():
                prompt = f"前情摘要：{previous_summary.strip()[:200]}\n\n本段对话：\n{prompt}"
            try:
                result = self.router.chat(
                    "fast_async",
                    build_messages("episode-compaction", user_input=prompt),
                    temperature=0.2,
                    max_tokens=220,
                )
                summary = sanitize_chat_text(result.content)[:220]
                if summary:
                    return sanitize_summary(summary, fallback=deterministic_fallback)
            except Exception:
                logger.warning("AI harness fallback (降级)", exc_info=True)
                pass

        return deterministic_fallback

    def _generate_conflict_analysis_impl(
        self,
        *,
        authorized_window_text: str,
        l3_rolling_summary: str | None = None,
        requester_memory_items: Sequence[str] = (),
    ) -> ConflictAnalysisBody:
        if not self.router.has_live_provider:
            return self._fallback_conflict_analysis()

        cards = self.retrieve_rag_cards(
            skill="conflict-mediation",
            query_text=authorized_window_text,
            allow_film=False,
        )
        messages = build_messages(
            "conflict-mediation",
            episode_summary=l3_rolling_summary,
            memory_items=requester_memory_items,
            rag_cards=[card.prompt_text for card in cards],
            selected_context=authorized_window_text,
            user_input="请帮我中立梳理这段授权对话中双方可能的感受、需要与温和起手建议。",
        )
        try:
            return run_verified_json(
                self.router,
                "primary",
                messages,
                ConflictAnalysisBody,
                max_repairs=1,
            )
        except (AICallError, VerificationFailedError, Exception):
            logger.warning("AI harness fallback (降级)", exc_info=True)
            return self._fallback_conflict_analysis()

    @staticmethod
    def _fallback_conflict_analysis() -> ConflictAnalysisBody:
        return ConflictAnalysisBody(
            summary="近期对话中双方似乎在回复节奏与被理解的期待上出现了一些错位，情绪略显紧绷。",
            requester_perspective=ConflictPerspective(
                emotional_expression="表达中带有等待落空后的焦急与委屈",
                position="希望得到更及时、更明确的回应与确认",
                underlying_need="可能需要确认彼此依然在意并能稳定联系",
            ),
            partner_perspective=ConflictPerspective(
                emotional_expression="回应偏简短或节奏偏慢，带有退后缓冲的倾向",
                position="可能需要先处理手头事务或缓一口气再沟通",
                underlying_need="也许在承受外部忙碌或怕越说越僵的压力，这需要再确认",
            ),
            possible_misunderstandings=[
                "文字回复偏短或延迟，可能被一方直接解读成不在乎，其实也许正忙于手头事务",
                "带着焦虑追问时，另一方或许容易感到被指责而退回沉默",
            ],
            recommendations=[
                "刚刚那段对话我也有点急，其实只是等消息时心里有点发慌，你忙完方便聊几句吗？",
                "我知道你今天也许也挺累的，等你喘口气了，我们挑个双方都轻松的时间慢慢理一理好吗？",
                "这件事我还在意，但先不想和你硬碰硬，等晚上九点半各自情绪稳一点我们接着谈。",
            ],
        )

    def _translate_bilateral_message_impl(
        self,
        raw_text: str,
        *,
        recent_couple_turns: Sequence[tuple[str, str]] = (),
        vocal_emotion: str | None = None,
    ) -> BilateralTranslateResponse:
        cleaned_raw = raw_text.strip()
        if contains_safety_risk(cleaned_raw):
            return BilateralTranslateResponse(
                original=cleaned_raw,
                emotion_detected="检测到强烈压力或人身安全风险，当前最先要紧的是你的安全",
                gentle_draft="我现在状态有点绷不住，先暂停一会儿对话，让我先确保自己处于安全的环境里。",
                empathy_draft="我现在情绪很重、需要一点时间先照顾好自己的安全，稍后再谈这件事。",
                valence="harsh_or_blaming",
                gentle_label="推荐版本一 · 先稳住安全",
                empathy_label="推荐版本二 · 暂停缓冲",
                can_send_original_directly=False,
            )
        if not self.router.has_live_provider:
            return self._fallback_bilateral_translation(cleaned_raw)

        messages = build_messages(
            "bilateral-relay",
            bilateral_context=recent_couple_turns,
            user_input=cleaned_raw,
            vocal_emotion=vocal_emotion,
        )
        try:
            payload = run_verified_json(
                self.router,
                "primary",
                messages,
                _BilateralRelayPayload,
                extra_validator=lambda p: validate_bilateral_relay_output(
                    cleaned_raw, p.gentle_draft, p.empathy_draft
                ),
                max_repairs=1,
            )
            gentle_label, empathy_label, can_direct = self._bilateral_labels_for_valence(
                payload.valence
            )
            return BilateralTranslateResponse(
                original=cleaned_raw,
                emotion_detected=payload.emotion_detected,
                gentle_draft=payload.gentle_draft,
                empathy_draft=payload.empathy_draft,
                valence=payload.valence,
                gentle_label=gentle_label,
                empathy_label=empathy_label,
                can_send_original_directly=can_direct,
            )
        except (AICallError, VerificationFailedError, Exception):
            logger.warning("AI harness fallback (降级)", exc_info=True)
            return self._fallback_bilateral_translation(cleaned_raw)

    @staticmethod
    def _classify_bilateral_valence(raw_text: str) -> BilateralValence:
        harsh_markers = (
            "你总是",
            "你每次都",
            "天天",
            "烦死了",
            "随便你",
            "算了",
            "滚",
            "敷衍",
            "根本不管",
            "有病",
            "受够了",
            "去死",
        )
        tense_markers = (
            "委屈",
            "难受",
            "失落",
            "生气",
            "气死",
            "不回",
            "冷落",
            "不在乎",
            "烦",
            "失望",
            "难过",
            "累",
        )
        if any(marker in raw_text for marker in harsh_markers):
            return "harsh_or_blaming"
        if any(marker in raw_text for marker in tense_markers):
            return "tense_or_hurt"
        return "warm_or_neutral"

    @staticmethod
    def _bilateral_labels_for_valence(valence: BilateralValence) -> tuple[str, str, bool]:
        if valence == "warm_or_neutral":
            return ("推荐版本一 · 更细腻温暖", "推荐版本二 · 更自然俏皮", True)
        return ("推荐版本一 · 去刺留心意", "推荐版本二 · 共情软着陆", False)

    @classmethod
    def _fallback_bilateral_translation(cls, raw_text: str) -> BilateralTranslateResponse:
        valence = cls._classify_bilateral_valence(raw_text)
        gentle_label, empathy_label, can_direct = cls._bilateral_labels_for_valence(valence)
        if valence == "warm_or_neutral":
            snippet = raw_text.strip()[:48] or "很想你"
            if "想你" in raw_text:
                gentle = "突然好想你呀，真希望能立刻到你身边好好抱抱你。"
                empathy = "这会儿满脑子都是你，忙完了我们多说会儿话好不好？"
            else:
                gentle = f"跟你说哦，{snippet}，心里一直惦记着你呢。"
                empathy = f"{snippet}～等你有空了，我们慢慢聊会儿天吧。"
            return BilateralTranslateResponse(
                original=raw_text,
                emotion_detected="这句话本身很温暖真诚，表达着你想靠近对方的心意",
                gentle_draft=gentle,
                empathy_draft=empathy,
                valence=valence,
                gentle_label=gentle_label,
                empathy_label=empathy_label,
                can_send_original_directly=can_direct,
            )

        softened = raw_text
        for harsh in ("你总是", "你每次都", "天天", "烦死了", "随便你", "算了", "滚"):
            softened = softened.replace(harsh, "")
        snippet = re.sub(r"[!！?？]+", "", softened).strip()[:48] or "刚才发生的事"
        return BilateralTranslateResponse(
            original=raw_text,
            emotion_detected="这句话里带着憋住的委屈和期待落空，其实你是想被认真看见",
            gentle_draft=(
                f"我刚才心里其实有点着急和委屈（关于「{snippet}」），"
                "并不是想指责你，只是希望我的感受能被认真听见。"
            ),
            empathy_draft=(
                f"我知道你那边也许正忙或累着，不过关于「{snippet}」我确实有点难受，"
                "等双方心稳一点时，我们好好对齐一下可以吗？"
            ),
            valence=valence,
            gentle_label=gentle_label,
            empathy_label=empathy_label,
            can_send_original_directly=can_direct,
        )

    @staticmethod
    def _extract_and_validate_blocks(
        raw_text: str,
    ) -> tuple[str, _MaMaiRichBlocksPayload]:
        match = _MAMAI_BLOCKS_RE.search(raw_text)
        blocks = _MaMaiRichBlocksPayload()
        stripped_text = raw_text
        if match:
            stripped_text = (raw_text[: match.start()] + raw_text[match.end() :]).strip()
            try:
                raw_json = json.loads(match.group(1))
                candidate = _MaMaiRichBlocksPayload.model_validate(raw_json)
                if not validate_safe_output(candidate):
                    blocks = candidate
            except (ValueError, json.JSONDecodeError, ValidationError):
                logger.warning("AI harness fallback (降级)", exc_info=True)
                blocks = _MaMaiRichBlocksPayload()
        else:
            # Strip incomplete trailing <mamai_blocks> tag if any
            tag_idx = stripped_text.lower().find("<mamai_blocks>")
            if tag_idx != -1:
                stripped_text = stripped_text[:tag_idx].strip()
        return sanitize_chat_text(stripped_text), blocks

    @staticmethod
    def suggest_prompts(*, has_anchor: bool) -> list[str]:
        return list(ANCHORED_CHAT_PROMPTS if has_anchor else DEFAULT_CHAT_PROMPTS)

    @staticmethod
    def _extract_suggested_draft(text: str) -> str | None:
        match = _QUOTED_DRAFT_RE.search(text)
        if not match:
            return None
        candidate = match.group(1).strip()
        return candidate if len(candidate) >= 4 else None

    def _fallback_chat_reply(
        self,
        *,
        user_input: str,
        selected_context: str | None,
        recent_turns: Sequence[tuple[str, str]] = (),
    ) -> MaMaiReplyResult:
        prompts = self.suggest_prompts(has_anchor=bool(selected_context))
        wants_stop_probing = any(
            word in user_input
            for word in ("先不深聊", "别提问", "不用问", "不想聊太多", "陪我待会儿", "只想要安慰")
        )
        if wants_stop_probing:
            return MaMaiReplyResult(
                content=(
                    "好，那我先不问任何问题。你今天已经很努力在消化这些情绪了，"
                    "就在这盏暖灯下歇一会儿，想怎么吐槽我都在这儿听着。"
                ),
                skill="mamai-chat",
                provider="local-fallback",
                suggested_draft=None,
                quick_prompts=prompts,
            )

        wants_direct_reply = any(
            word in user_input
            for word in ("怎么回", "回复", "开口", "怎么说", "不带刺", "表达", "拟回复")
        )
        has_choice_submission = (
            "【我的选择】" in user_input or "浅聊快回" in user_input or "深度梳理" in user_input
        )
        turn_pairs = len(recent_turns) // 2

        if has_choice_submission:
            if "浅聊快回" in user_input and turn_pairs < 2:
                return MaMaiReplyResult(
                    content=(
                        "收到，谢谢你让我知道你此刻更想先抓重点。有委屈和失落是很正常的，"
                        "我们再核对两个小问题，下一轮我就直接给你可发的回复草稿。"
                    ),
                    skill="mamai-chat",
                    provider="local-fallback",
                    quick_prompts=prompts,
                    questions=[
                        MaMaiQuestionBlock(
                            id="shallow-goal",
                            title="这一轮你最希望 TA 听到哪一层心意？",
                            allow_multiple=False,
                            options=[
                                "让他知道我其实很在意，但不想吵架",
                                "把期望说清楚，约一个双方方便的时间再聊",
                                "先稳住气氛，留个温柔台阶彼此缓一缓",
                            ],
                        ),
                        MaMaiQuestionBlock(
                            id="shallow-tone",
                            title="你更喜欢哪种说话分寸？",
                            allow_multiple=False,
                            options=[
                                "软一点，带着点坦白的小示弱",
                                "平和直接，不带刺地把事说清",
                            ],
                        ),
                    ],
                )

            if "深度梳理" in user_input and turn_pairs < 2:
                return MaMaiReplyResult(
                    content=(
                        "谢谢你愿意再往深处多看一步，心里紧绷着其实很耗神。先抱抱此刻还在硬撑的自己，"
                        "我们顺着刚才的感受再往下轻轻摸一层："
                    ),
                    skill="mamai-chat",
                    provider="local-fallback",
                    quick_prompts=prompts,
                    questions=[
                        MaMaiQuestionBlock(
                            id="eft-hurt",
                            title="把表层火气拨开一点，刚才那一刻最让你心头发酸的是？",
                            allow_multiple=True,
                            options=[
                                "感觉自己排在了很多事情后面，怕分量变轻",
                                "心里攒了一堆话，却突然找不到安全接住我的人",
                                "总是我在主动找台阶，有点委屈和疲惫",
                            ],
                        ),
                        MaMaiQuestionBlock(
                            id="eft-need",
                            title="如果不用装作无所谓，你最渴望 TA 现在怎么接住你？",
                            allow_multiple=False,
                            options=[
                                "先别讲道理，只要一句“我在，刚才忽略你的感受了”",
                                "认真解释刚才的情况，让我心里落到实处",
                                "给一个明确的下一次见面/连线小约定",
                            ],
                        ),
                    ],
                )

            draft_emotion = (
                "我看到你发的消息了，刚才我其实有点失落和委屈，只是因为太在意我们才会心里紧绷。"
            )
            draft_need = (
                "我现在情绪缓下来一点了，等双方都方便的时候，我们好好听听彼此真实想法可以吗？"
            )
            return MaMaiReplyResult(
                content=(
                    "谢谢你坦诚选出自己的感受，我已经把你真正卡住和在意的点理清了。"
                    f"你可以试着这样开口：「{draft_emotion}」"
                ),
                skill="mamai-chat",
                provider="local-fallback",
                suggested_draft=draft_emotion,
                quick_prompts=prompts,
                table=MaMaiTableBlock(
                    headers=["梳理维度", "看见的核心"],
                    rows=[
                        ["表面摩擦", "等待或语气落差带来防卫与紧绷"],
                        ["心底真正在意", "希望被放在心上、感受被温柔接住"],
                        ["沟通切入点", "用“我感到…我期待…”替代对对方意图的猜测"],
                    ],
                ),
                draft_cards=[
                    MaMaiDraftCard(label="只说心情", text=draft_emotion),
                    MaMaiDraftCard(label="温和说需要", text=draft_need),
                ],
            )

        if wants_direct_reply:
            draft_emotion = (
                "我看到你发来的消息了，我现在有点在乎这件事，方便的时候我们可以慢慢聊聊吗？"
            )
            draft_need = "其实我今天只是有点想你和需要被安抚，等你手头忙完，能陪我聊几句吗？"
            content = (
                "好，不绕弯子，我们先把刺去掉、保留你的真心话。"
                f"你可以直接试着用这一句开头：「{draft_emotion}」"
            )
            return MaMaiReplyResult(
                content=content,
                skill="mamai-chat",
                provider="local-fallback",
                suggested_draft=draft_emotion,
                quick_prompts=prompts,
                table=MaMaiTableBlock(
                    headers=["回应角度", "适用效果"],
                    rows=[
                        ["柔和起手（只说心情）", "降温不指责，对方更容易接住你的在意"],
                        ["明确需要（约定节点）", "直接给出温和请求，减少来回猜忌"],
                    ],
                ),
                draft_cards=[
                    MaMaiDraftCard(label="柔和起手", text=draft_emotion),
                    MaMaiDraftCard(label="明确需要", text=draft_need),
                ],
            )

        needs_structured_probing = bool(selected_context) or any(
            cue in user_input
            for cue in (
                "委屈",
                "堵",
                "吵架",
                "冷战",
                "卡",
                "纠结",
                "不知道",
                "难受",
                "失落",
                "生气",
                "烦",
                "理一理",
            )
        )
        if not needs_structured_probing:
            return MaMaiReplyResult(
                content=(
                    "听到你这么说，辛苦你今天扛了这么多。"
                    "先不用急着整理什么道理，就在这里歇一会儿，想怎么跟我说都可以。"
                ),
                skill="mamai-chat",
                provider="local-fallback",
                suggested_draft=None,
                quick_prompts=prompts,
                questions=[],
            )

        opener = (
            "我陪你一起看看刚才选中的这段对话，面对文字留白时心里会发紧太正常了。"
            if selected_context
            else "听到你这么说，感觉你心里攒了不少没说出口的委屈或无力。"
        )
        return MaMaiReplyResult(
            content=f"{opener}我先试着核对一下你的浅层感受，也把节奏交给你选：",
            skill="mamai-chat",
            provider="local-fallback",
            suggested_draft=None,
            quick_prompts=prompts,
            questions=[
                MaMaiQuestionBlock(
                    id="stage1-feeling",
                    title="下面哪种感受最接近你此刻心里的卡点？",
                    allow_multiple=True,
                    options=[
                        "期待落空后的失落，觉得没被及时放在心上",
                        "想表达不满又怕越吵越僵，正憋着难受",
                        "其实只是今天太累了，想讨一个偏爱和抱抱",
                    ],
                ),
                MaMaiQuestionBlock(
                    id="stage1-depth",
                    title="你希望麦麦接下来怎么陪你聊？（由你决定深浅）",
                    allow_multiple=False,
                    options=[
                        "浅聊快回：问我1轮关键倾向，马上帮我拟回复",
                        "深度梳理：分2~3轮帮我理透情绪与真实需要",
                        "先不深聊：别提问了，就站我这边陪我吐槽安慰我",
                    ],
                ),
            ],
        )


class HarnessTextAnalysisProvider:
    """Adapter exposing MaMaiHarness Private Vent analysis via TextAnalysisProvider protocol."""

    def __init__(self, harness: MaMaiHarness) -> None:
        self.harness = harness

    def analyze(self, text: str) -> TextAnalysisResult:
        return self.harness.analyze_private_vent(text)


class HarnessResponseGuidanceProvider:
    """Adapter exposing MaMaiHarness guidance via ResponseGuidanceProvider protocol."""

    def __init__(self, harness: MaMaiHarness) -> None:
        self.harness = harness

    def build_response_guidance(self, received_text: str) -> ResponseGuidanceResult:
        return self.harness.build_response_guidance(received_text)

    def check_response_draft(self, draft: str) -> ResponseDraftCheck:
        return self.harness.check_response_draft(draft)
