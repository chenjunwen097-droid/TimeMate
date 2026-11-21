from __future__ import annotations

import re
from collections.abc import Iterator, Sequence
from dataclasses import dataclass, field
from typing import Any

from app.ai.context import build_messages
from app.ai.providers import AICallError, AIProviderRouter
from app.ai.rag import KnowledgeRetriever, RetrievedKnowledgeCard
from app.ai.skills import SAFETY_SUPPORT_MESSAGE
from app.ai.verifier import (
    VerificationFailedError,
    contains_safety_risk,
    run_verified_json,
    sanitize_chat_text,
    sanitize_stream_sentence,
    validate_safe_output,
)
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

_QUOTED_DRAFT_RE = re.compile(r"「([^」]{4,180})」")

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
    ) -> None:
        self.settings = settings
        self.router = router or AIProviderRouter(settings)
        self.rag_retriever = rag_retriever
        self.fallback_text_provider = fallback_text_provider or LocalChineseTextAnalysisProvider()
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
            return self.rag_retriever.retrieve(
                skill=skill,
                query_text=query_text,
                allow_film=allow_film,
            )
        except Exception:
            return []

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
            return self.fallback_text_provider.analyze(text)

    def build_response_guidance(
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
            return self.fallback_guidance_provider.build_response_guidance(received_text)

    def check_response_draft(self, draft: str) -> ResponseDraftCheck:
        return self.fallback_guidance_provider.check_response_draft(draft)

    def reply_mamai_chat(
        self,
        *,
        user_input: str,
        episode_summary: str | None = None,
        selected_context: str | None = None,
        recent_turns: Sequence[tuple[str, str]] = (),
        allow_film: bool = True,
        pre_retrieved_cards: Sequence[RetrievedKnowledgeCard] | None = None,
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
            rag_cards=[card.prompt_text for card in cards],
            selected_context=selected_context,
            recent_turns=recent_turns,
            user_input=user_input,
        )

        try:
            response = self.router.chat("primary", messages, temperature=0.75, max_tokens=600)
            cleaned = sanitize_chat_text(response.content)
            violations = validate_safe_output(cleaned)
            if violations:
                repair_messages = [
                    *messages,
                    {"role": "assistant", "content": cleaned},
                    {
                        "role": "user",
                        "content": (
                            f"刚才的回复触发了边界提醒：{'；'.join(violations)}"
                            "请立即改写为温柔、克制、不臆测对方恶意且无临床诊断词的新回复。"
                        ),
                    },
                ]
                repaired = self.router.chat(
                    "primary", repair_messages, temperature=0.4, max_tokens=600
                )
                cleaned = sanitize_chat_text(repaired.content)
                if validate_safe_output(cleaned):
                    return self._fallback_chat_reply(
                        user_input=user_input,
                        selected_context=selected_context,
                    )
            return MaMaiReplyResult(
                content=cleaned,
                skill="mamai-chat",
                provider=f"{response.provider}:{response.model}",
                suggested_draft=self._extract_suggested_draft(cleaned),
                quick_prompts=self.suggest_prompts(has_anchor=bool(selected_context)),
                rag_card_ids=[card.id for card in cards],
                rag_film_used=any(card.category == "film" for card in cards),
            )
        except Exception:
            return self._fallback_chat_reply(
                user_input=user_input,
                selected_context=selected_context,
            )

    def stream_mamai_chat(
        self,
        *,
        user_input: str,
        episode_summary: str | None = None,
        selected_context: str | None = None,
        recent_turns: Sequence[tuple[str, str]] = (),
        allow_film: bool = True,
        pre_retrieved_cards: Sequence[RetrievedKnowledgeCard] | None = None,
    ) -> tuple[str, Iterator[str]]:
        if contains_safety_risk(user_input):
            return "safety-support", iter([SAFETY_SUPPORT_MESSAGE])

        if not self.router.has_live_provider:
            fallback = self._fallback_chat_reply(
                user_input=user_input,
                selected_context=selected_context,
            )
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
            rag_cards=[card.prompt_text for card in cards],
            selected_context=selected_context,
            recent_turns=recent_turns,
            user_input=user_input,
        )

        def _generate() -> Iterator[str]:
            emitted_any = False
            buffer = ""
            sentence_end_re = re.compile(r"[。！？\n.!?]")
            try:
                for chunk in self.router.stream_chat(
                    "primary", messages, temperature=0.75, max_tokens=600
                ):
                    if not chunk:
                        continue
                    buffer += chunk
                    while True:
                        match = sentence_end_re.search(buffer)
                        if not match:
                            break
                        cut = match.end()
                        sentence = buffer[:cut]
                        buffer = buffer[cut:]
                        safe = sanitize_stream_sentence(sentence)
                        if safe:
                            emitted_any = True
                            yield safe
                if buffer:
                    safe = sanitize_stream_sentence(buffer)
                    if safe:
                        emitted_any = True
                        yield safe
            except Exception:
                if not emitted_any:
                    fallback = self._fallback_chat_reply(
                        user_input=user_input,
                        selected_context=selected_context,
                    )
                    yield fallback.content
                    return
            if not emitted_any:
                fallback = self._fallback_chat_reply(
                    user_input=user_input,
                    selected_context=selected_context,
                )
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
            return (previous_summary or "").strip()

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
                    return summary
            except Exception:
                pass

        user_snippets = [text[:60] for role, text in filtered if role == "user"]
        if user_snippets:
            return f"这段聊到了：{'；'.join(user_snippets[-2:])}"[:200]
        return (previous_summary or "一段私密对话")[:200]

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
    ) -> MaMaiReplyResult:
        wants_reply = any(
            word in user_input for word in ("怎么回", "回复", "开口", "怎么说", "不带刺", "表达")
        )
        if wants_reply:
            draft = "我看到你发来的消息了，我现在有点在乎这件事，方便的时候我们可以慢慢聊聊吗？"
            content = (
                "先别急着把情绪一次性压住或顶回去。你可以试着用一句温和、不预设对方恶意的表达起头，"
                f"比如：「{draft}」\n\n你想先聊聊你此刻最委屈的那部分吗？"
            )
            return MaMaiReplyResult(
                content=content,
                skill="mamai-chat",
                provider="local-fallback",
                suggested_draft=draft,
                quick_prompts=self.suggest_prompts(has_anchor=bool(selected_context)),
            )

        if selected_context:
            content = (
                "我陪你一起看看刚才选中的这段对话。面对文字消息时，我们很容易因为语气留白而觉得委屈或紧绷。\n"
                "现在这一刻，这句话最让你在意或心里发紧的点是什么？"
            )
        elif any(word in user_input for word in ("难过", "委屈", "失落", "累", "卡")):
            content = (
                "听到你这么说，感觉你心里攒了不少委屈和疲惫。先在这里慢下来，不用急着变得通情达理。\n"
                "愿意跟我多说说，刚才具体发生了哪件小事让你突然觉得有点难受吗？"
            )
        else:
            content = (
                "我在这里听你说。无论是想先把心里混乱的感受倒出来，还是想一起琢磨怎么跟对方表达，"
                "都可以按你舒服的节奏慢慢聊。"
            )
        return MaMaiReplyResult(
            content=content,
            skill="mamai-chat",
            provider="local-fallback",
            suggested_draft=None,
            quick_prompts=self.suggest_prompts(has_anchor=bool(selected_context)),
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
