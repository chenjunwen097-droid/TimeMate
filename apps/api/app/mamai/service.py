from __future__ import annotations

import json
import logging
import re
from collections.abc import Callable, Sequence
from dataclasses import dataclass, field
from datetime import UTC, datetime, timedelta
from typing import Any
from uuid import uuid4

from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.ai.harness import MaMaiHarness, MaMaiReplyResult
from app.ai.memory import MemoryManager
from app.ai.rag import FILM_COOLDOWN_TURNS, RetrievedKnowledgeCard
from app.ai.verifier import contains_safety_risk, sanitize_chat_text, validate_safe_output
from app.errors import APIError
from app.mamai.schemas import (
    BilateralTranslateResponse,
    MaMaiDraftCard,
    MaMaiEpisodeResponse,
    MaMaiHistoryResponse,
    MaMaiMessageResponse,
    MaMaiNewTopicResponse,
    MaMaiPreferencesResponse,
    MaMaiQuestionBlock,
    MaMaiSendMessageResponse,
    MaMaiTableBlock,
    PrivateMemoryListResponse,
    PrivateMemoryResponse,
)
from app.models import AssistantEpisode, AssistantMessage, CoupleMember, Message, User
from app.providers.speech_to_text import VALID_VOCAL_EMOTIONS
from app.settings import Settings
from app.storage.object_keys import is_couple_shared_media_key
from app.storage.s3_clients import build_internal_s3_client

logger = logging.getLogger(__name__)
EPISODE_SILENCE_TIMEOUT = timedelta(hours=6)
_IDEMPOTENCY_KEY_RE = re.compile(r"^[A-Za-z0-9_-]{8,128}$")
COMPACTION_TURN_THRESHOLD = 12
KEEP_RECENT_TURNS = 4


@dataclass(frozen=True)
class PreparedStreamContext:
    episode_id: str
    user_message: MaMaiMessageResponse
    episode_summary: str | None
    selected_context: str | None
    recent_turns: list[tuple[str, str]]
    has_anchor: bool
    allow_film: bool = True
    rag_cards: list[RetrievedKnowledgeCard] = field(default_factory=list)
    memory_items: list[str] = field(default_factory=list)
    vocal_emotion: str | None = None
    is_replay: bool = False
    existing_assistant: MaMaiMessageResponse | None = None
    replay_response: MaMaiSendMessageResponse | None = None


@dataclass(frozen=True)
class _SelectedAnchor:
    message_id: str
    preview: str
    sender_role: str
    context_text: str
    image_caption: str | None


class MaMaiService:
    """Persists private Assistant Conversation streams, episodes, and compaction."""

    def __init__(
        self,
        session: Session,
        settings: Settings,
        harness: MaMaiHarness,
        *,
        clock: Callable[[], datetime] | None = None,
        audio_storage: Any = None,
        speech_provider: Any = None,
    ) -> None:
        self.session = session
        self.settings = settings
        self.harness = harness
        self.clock = clock or (lambda: datetime.now(UTC))
        self.audio_storage = audio_storage
        self.speech_provider = speech_provider

    def get_history(self, *, user_id: str, limit: int = 60) -> MaMaiHistoryResponse:
        now = self.clock()
        episode = self._get_or_create_active_episode(user_id=user_id, now=now)
        self._invalidate_recalled_anchor(episode)
        messages = self.session.scalars(
            select(AssistantMessage)
            .where(AssistantMessage.user_id == user_id)
            .order_by(AssistantMessage.created_at.desc(), AssistantMessage.id.desc())
            .limit(max(1, min(limit, 200)))
        ).all()
        chronological = list(reversed(messages))
        self.session.commit()
        return MaMaiHistoryResponse(
            items=[self._to_message_response(item) for item in chronological],
            active_episode=self._to_episode_response(episode),
            quick_prompts=self.harness.suggest_prompts(
                has_anchor=episode.anchor_message_id is not None
            ),
        )

    def start_new_topic(
        self,
        *,
        user_id: str,
        selected_message_id: str | None = None,
        schedule_compaction: Callable[[str], None] | None = None,
    ) -> MaMaiNewTopicResponse:
        now = self.clock()
        anchor = (
            self._resolve_selected_anchor(user_id=user_id, message_id=selected_message_id)
            if selected_message_id
            else None
        )
        current = self._latest_active_episode(user_id=user_id)
        archived_to_compact: str | None = None
        if current is not None:
            if schedule_compaction is not None:
                self._archive_episode(current, now=now, run_compaction=False)
                if current.turn_count > 0:
                    archived_to_compact = current.id
            else:
                self._archive_episode(current, now=now)

        episode = AssistantEpisode(
            id=str(uuid4()),
            user_id=user_id,
            anchor_message_id=anchor.message_id if anchor else None,
            anchor_preview=anchor.preview if anchor else None,
            anchor_sender_role=anchor.sender_role if anchor else None,
            anchor_image_caption=anchor.image_caption if anchor else None,
            status="active",
            turn_count=0,
            created_at=now,
            updated_at=now,
        )
        self.session.add(episode)
        self.session.flush()

        divider = AssistantMessage(
            id=str(uuid4()),
            user_id=user_id,
            episode_id=episode.id,
            role="divider",
            content="开始新话题",
            metadata_json=self._dump_meta(
                {
                    "anchor_message_id": anchor.message_id if anchor else None,
                    "anchor_preview": anchor.preview if anchor else None,
                }
            ),
            created_at=now,
        )
        self.session.add(divider)
        self.session.commit()
        if archived_to_compact is not None and schedule_compaction is not None:
            schedule_compaction(archived_to_compact)
        return MaMaiNewTopicResponse(
            active_episode=self._to_episode_response(episode),
            divider_message=self._to_message_response(divider),
            quick_prompts=self.harness.suggest_prompts(has_anchor=anchor is not None),
        )

    def send_message(
        self,
        *,
        user_id: str,
        content: str,
        selected_message_id: str | None = None,
        vocal_emotion: str | None = None,
        schedule_compaction: Callable[[str], None] | None = None,
        idempotency_key: str | None = None,
        client_request_id: str | None = None,
    ) -> MaMaiSendMessageResponse:
        prepared = self.prepare_stream_message(
            user_id=user_id,
            content=content,
            selected_message_id=selected_message_id,
            vocal_emotion=vocal_emotion,
            schedule_compaction=schedule_compaction,
            idempotency_key=idempotency_key,
            client_request_id=client_request_id,
        )
        if prepared.replay_response is not None:
            return prepared.replay_response
        if prepared.existing_assistant is not None:
            return self.finalize_stream_message(
                user_id=user_id,
                episode_id=prepared.episode_id,
                user_message=prepared.user_message,
                assistant_text=prepared.existing_assistant.content,
                skill_used=prepared.existing_assistant.skill_used or "mamai-chat",
                provider_used="idempotent-replay",
                safety_triggered=prepared.existing_assistant.safety_triggered,
                has_anchor=prepared.has_anchor,
            )
        reply = self.harness.reply_mamai_chat(
            user_input=content,
            episode_summary=prepared.episode_summary,
            memory_items=prepared.memory_items,
            selected_context=prepared.selected_context,
            recent_turns=prepared.recent_turns,
            allow_film=prepared.allow_film,
            pre_retrieved_cards=prepared.rag_cards,
            vocal_emotion=prepared.vocal_emotion,
            _trace_user_id=user_id,
        )
        return self.finalize_stream_message(
            user_id=user_id,
            episode_id=prepared.episode_id,
            user_message=prepared.user_message,
            assistant_text=reply.content,
            skill_used=reply.skill,
            provider_used=reply.provider,
            safety_triggered=reply.safety_triggered,
            has_anchor=prepared.has_anchor,
            reply_override=reply,
            rag_card_ids=reply.rag_card_ids,
            rag_film_used=reply.rag_film_used,
        )

    def prepare_stream_message(
        self,
        *,
        user_id: str,
        content: str,
        selected_message_id: str | None = None,
        vocal_emotion: str | None = None,
        schedule_compaction: Callable[[str], None] | None = None,
        idempotency_key: str | None = None,
        client_request_id: str | None = None,
    ) -> PreparedStreamContext:
        # I5 (Idempotency-Key header/body) and I15 (client_request_id column)
        # coexist: either key replays, and new turns store both (below).
        if idempotency_key is not None:
            if not _IDEMPOTENCY_KEY_RE.fullmatch(idempotency_key):
                raise APIError(422, "invalid_idempotency_key", "Invalid idempotency key")
            replay = self._find_idempotent_replay(user_id=user_id, idempotency_key=idempotency_key)
            if replay is not None:
                return replay
        if client_request_id:
            client_replay = self._find_client_request_replay(
                user_id=user_id, client_request_id=client_request_id
            )
            if client_replay is not None:
                response, user_msg = client_replay
                return PreparedStreamContext(
                    episode_id=user_msg.episode_id,
                    user_message=self._to_message_response(user_msg),
                    episode_summary=None,
                    selected_context=None,
                    recent_turns=[],
                    has_anchor=False,
                    replay_response=response,
                )
        effective_vocal_emotion = self._resolve_effective_vocal_emotion(
            user_id=user_id,
            vocal_emotion=vocal_emotion,
        )
        now = self.clock()
        episode = self._ensure_active_episode(
            user_id=user_id,
            selected_message_id=selected_message_id,
            now=now,
            schedule_compaction=schedule_compaction,
        )
        self._invalidate_recalled_anchor(episode)
        prior_turns = self._episode_turns(episode.id)
        episode_summary, recent_turns = self._maybe_compact_active_window(
            episode,
            prior_turns,
            schedule_compaction=schedule_compaction,
        )
        selected_context = self._episode_selected_context(episode)
        allow_film = self._can_use_film_card(user_id=user_id)
        memory_items = MemoryManager.format_l2_prompt_items(
            self.session,
            user_id=user_id,
            now=now,
        )
        rag_cards = (
            []
            if contains_safety_risk(content)
            else self.harness.retrieve_rag_cards(
                skill="mamai-chat",
                query_text=f"{selected_context or ''}\n{content}",
                allow_film=allow_film,
            )
        )

        existing_user_msg = (
            self.session.scalar(
                select(AssistantMessage).where(
                    AssistantMessage.user_id == user_id,
                    AssistantMessage.client_request_id == client_request_id,
                )
            )
            if client_request_id
            else None
        )
        if existing_user_msg is not None:
            # Stream persisted the user turn but never finalized; reuse it
            # (episode may differ if a new topic started meanwhile: keep the
            # original episode so the pair stays together).
            episode = self.session.get(AssistantEpisode, existing_user_msg.episode_id) or episode
            return PreparedStreamContext(
                episode_id=episode.id,
                user_message=self._to_message_response(existing_user_msg),
                episode_summary=episode_summary,
                selected_context=selected_context,
                recent_turns=recent_turns,
                has_anchor=episode.anchor_message_id is not None,
                allow_film=allow_film,
                rag_cards=rag_cards,
                memory_items=memory_items,
                vocal_emotion=effective_vocal_emotion,
            )
        user_msg = AssistantMessage(
            id=str(uuid4()),
            user_id=user_id,
            episode_id=episode.id,
            role="user",
            content=content,
            client_request_id=client_request_id,
            metadata_json=self._dump_meta(
                {
                    "anchor_message_id": episode.anchor_message_id,
                    "anchor_preview": episode.anchor_preview,
                    "idempotency_key": idempotency_key,
                }
            ),
            created_at=now,
        )
        self.session.add(user_msg)
        episode.updated_at = now
        self.session.commit()

        return PreparedStreamContext(
            episode_id=episode.id,
            user_message=self._to_message_response(user_msg),
            episode_summary=episode_summary,
            selected_context=selected_context,
            recent_turns=recent_turns,
            has_anchor=episode.anchor_message_id is not None,
            allow_film=allow_film,
            rag_cards=rag_cards,
            memory_items=memory_items,
            vocal_emotion=effective_vocal_emotion,
        )

    def finalize_stream_message(
        self,
        *,
        user_id: str,
        episode_id: str,
        user_message: MaMaiMessageResponse,
        assistant_text: str,
        skill_used: str,
        provider_used: str,
        safety_triggered: bool,
        has_anchor: bool,
        reply_override: MaMaiReplyResult | None = None,
        rag_card_ids: Sequence[str] = (),
        rag_film_used: bool = False,
    ) -> MaMaiSendMessageResponse:
        now = self.clock()
        episode = self.session.scalar(
            select(AssistantEpisode).where(
                AssistantEpisode.id == episode_id,
                AssistantEpisode.user_id == user_id,
            )
        )
        if episode is None:
            raise APIError(404, "episode_not_found", "Assistant episode not found")
        existing_assistant = self._find_assistant_reply(user_message.id)
        if existing_assistant is not None:
            return MaMaiSendMessageResponse(
                user_message=user_message,
                assistant_message=self._to_message_response(existing_assistant),
                active_episode=self._to_episode_response(episode),
                quick_prompts=self.harness.suggest_prompts(has_anchor=has_anchor),
            )

        existing_assistant = self._assistant_reply_after(
            episode_id=episode_id, user_message_id=user_message.id
        )
        if existing_assistant is not None:
            return MaMaiSendMessageResponse(
                user_message=user_message,
                assistant_message=self._to_message_response(existing_assistant),
                active_episode=self._to_episode_response(episode),
                quick_prompts=self.harness.suggest_prompts(has_anchor=has_anchor),
            )

        effective_card_ids = [] if safety_triggered else list(rag_card_ids)
        effective_film_used = False if safety_triggered else bool(rag_film_used)

        cleaned = sanitize_chat_text(assistant_text)
        if not cleaned or validate_safe_output(cleaned):
            fallback = self.harness.reply_mamai_chat(
                user_input=user_message.content,
                episode_summary=episode.summary,
                selected_context=self._episode_selected_context(episode),
                recent_turns=(),
            )
            cleaned = fallback.content
            skill_used = fallback.skill
            safety_triggered = fallback.safety_triggered
            effective_card_ids = []
            effective_film_used = False
            reply_override = fallback

        suggested_draft = (
            reply_override.suggested_draft
            if reply_override is not None
            else self.harness._extract_suggested_draft(cleaned)
        )
        quick_prompts = (
            reply_override.quick_prompts
            if reply_override is not None
            else self.harness.suggest_prompts(has_anchor=has_anchor)
        )
        table_block = reply_override.table if reply_override is not None else None
        question_blocks = list(reply_override.questions) if reply_override is not None else []
        draft_card_blocks = list(reply_override.draft_cards) if reply_override is not None else []
        if not draft_card_blocks and suggested_draft:
            draft_card_blocks = [MaMaiDraftCard(label="温和表达", text=suggested_draft)]

        # Ensure assistant message timestamp never precedes user message on fast clocks.
        user_created = self._as_utc(user_message.created_at)
        assistant_created = (
            now if self._as_utc(now) > user_created else user_created + timedelta(milliseconds=1)
        )
        assistant_msg = AssistantMessage(
            id=str(uuid4()),
            user_id=user_id,
            episode_id=episode.id,
            role="assistant",
            content=cleaned,
            metadata_json=self._dump_meta(
                {
                    "suggested_draft": suggested_draft,
                    "quick_prompts": quick_prompts,
                    "table": table_block.model_dump() if table_block else None,
                    "questions": [q.model_dump() for q in question_blocks],
                    "draft_cards": [d.model_dump() for d in draft_card_blocks],
                    "skill_used": skill_used,
                    "provider_used": provider_used,
                    "safety_triggered": safety_triggered,
                    "rag_card_ids": effective_card_ids,
                    "rag_film_used": effective_film_used,
                    "in_reply_to_user_message_id": user_message.id,
                }
            ),
            created_at=assistant_created,
        )
        self.session.add(assistant_msg)
        episode.turn_count = episode.turn_count + 1
        episode.updated_at = assistant_created
        if not safety_triggered:
            MemoryManager.extract_private_memories_from_turn(
                self.session,
                user_id=user_id,
                user_text=user_message.content,
                now=now,
            )
        self.session.commit()

        return MaMaiSendMessageResponse(
            user_message=user_message,
            assistant_message=self._to_message_response(assistant_msg),
            active_episode=self._to_episode_response(episode),
            quick_prompts=quick_prompts,
        )

    def _assistant_reply_after(
        self, *, episode_id: str, user_message_id: str
    ) -> AssistantMessage | None:
        user_row = self.session.get(AssistantMessage, user_message_id)
        if user_row is None:
            return None
        return self.session.scalar(
            select(AssistantMessage)
            .where(
                AssistantMessage.episode_id == episode_id,
                AssistantMessage.role == "assistant",
                AssistantMessage.created_at >= user_row.created_at,
                AssistantMessage.id != user_message_id,
            )
            .order_by(AssistantMessage.created_at.asc(), AssistantMessage.id.asc())
            .limit(1)
        )

    def _find_client_request_replay(
        self, *, user_id: str, client_request_id: str
    ) -> tuple[MaMaiSendMessageResponse, AssistantMessage] | None:
        user_msg = self.session.scalar(
            select(AssistantMessage).where(
                AssistantMessage.user_id == user_id,
                AssistantMessage.client_request_id == client_request_id,
            )
        )
        if user_msg is None:
            return None
        assistant = self._assistant_reply_after(
            episode_id=user_msg.episode_id, user_message_id=user_msg.id
        )
        if assistant is None:
            return None
        episode = self.session.get(AssistantEpisode, user_msg.episode_id)
        if episode is None:
            return None
        return (
            MaMaiSendMessageResponse(
                user_message=self._to_message_response(user_msg),
                assistant_message=self._to_message_response(assistant),
                active_episode=self._to_episode_response(episode),
                quick_prompts=self.harness.suggest_prompts(
                    has_anchor=episode.anchor_message_id is not None
                ),
            ),
            user_msg,
        )

    def list_private_memories(self, *, user_id: str) -> PrivateMemoryListResponse:
        rows = MemoryManager.list_private_memories(
            self.session,
            user_id=user_id,
            now=self.clock(),
        )
        return PrivateMemoryListResponse(
            items=[
                PrivateMemoryResponse(
                    id=row.id,
                    category=row.category,
                    summary=row.summary,
                    confidence=row.confidence,
                    last_confirmed_at=row.last_confirmed_at,
                    expires_at=row.expires_at,
                )
                for row in rows
            ]
        )

    def delete_private_memory(self, *, user_id: str, memory_id: str) -> None:
        deleted = MemoryManager.delete_private_memory(
            self.session,
            user_id=user_id,
            memory_id=memory_id,
        )
        if not deleted:
            raise APIError(404, "memory_not_found", "Private memory not found")

    def clear_private_memories(self, *, user_id: str) -> int:
        return MemoryManager.clear_private_memories(self.session, user_id=user_id)

    def get_preferences(self, *, user_id: str) -> MaMaiPreferencesResponse:
        user = self.session.get(User, user_id)
        enabled = bool(user.vocal_emotion_enabled) if user is not None else True
        return MaMaiPreferencesResponse(vocal_emotion_enabled=enabled)

    def update_preferences(
        self,
        *,
        user_id: str,
        vocal_emotion_enabled: bool,
    ) -> MaMaiPreferencesResponse:
        user = self.session.get(User, user_id)
        if user is None:
            raise APIError(404, "user_not_found", "User not found")
        user.vocal_emotion_enabled = bool(vocal_emotion_enabled)
        self.session.commit()
        return MaMaiPreferencesResponse(vocal_emotion_enabled=bool(user.vocal_emotion_enabled))

    def _resolve_effective_vocal_emotion(
        self,
        *,
        user_id: str,
        vocal_emotion: str | None,
    ) -> str | None:
        if not vocal_emotion:
            return None
        normalized = vocal_emotion.strip().lower()
        if normalized not in VALID_VOCAL_EMOTIONS:
            return None
        user = self.session.get(User, user_id)
        if user is not None and not bool(user.vocal_emotion_enabled):
            return None
        return normalized

    # NOTE (挂起): bilateral 把 partner 原话送外部模型的同意口径待 Williams
    # 拍板（spec 挂起清单）；在此之前不改变现有行为。
    def translate_bilateral_message(
        self,
        *,
        user_id: str,
        content: str,
        vocal_emotion: str | None = None,
    ) -> BilateralTranslateResponse:
        effective_vocal_emotion = self._resolve_effective_vocal_emotion(
            user_id=user_id,
            vocal_emotion=vocal_emotion,
        )
        recent_turns: list[tuple[str, str]] = []
        membership = self.session.get(CoupleMember, user_id)
        if membership is not None:
            rows = self.session.scalars(
                select(Message)
                .where(
                    Message.couple_id == membership.couple_id,
                    Message.recalled_at.is_(None),
                )
                .order_by(Message.created_at.desc(), Message.id.desc())
                .limit(12)
            ).all()
            for msg in reversed(rows):
                meta = msg.message_metadata
                if meta.get("bilateral_kind") in {"invite", "accept"}:
                    continue
                if msg.capsule_sealed_for(user_id):
                    # Sealed capsule must not enter MaMai context pre-unseal.
                    recent_turns.append(("伴侣", "[情感胶囊·未拆封]"))
                    continue
                text = (msg.content or "").strip()
                if not text:
                    if msg.message_type == "voice":
                        text = "[语音消息]"
                    elif msg.message_type == "image":
                        text = "[图片消息]"
                    else:
                        continue
                speaker = "我" if msg.sender_id == user_id else "伴侣"
                recent_turns.append((speaker, text[:180]))
            recent_turns = recent_turns[-6:]
        return self.harness.translate_bilateral_message(
            content,
            recent_couple_turns=recent_turns,
            vocal_emotion=effective_vocal_emotion,
            _trace_user_id=user_id,
        )

    def _invalidate_recalled_anchor(self, episode: AssistantEpisode) -> None:
        if not episode.anchor_message_id:
            return
        anchor = self.session.get(Message, episode.anchor_message_id)
        if anchor is None or anchor.recalled_at is not None:
            episode.anchor_message_id = None
            episode.anchor_preview = None
            episode.anchor_sender_role = None
            episode.anchor_image_caption = None

    def _find_assistant_reply(self, user_message_id: str) -> AssistantMessage | None:
        marker = f'"in_reply_to_user_message_id":"{user_message_id}"'
        return self.session.scalar(
            select(AssistantMessage)
            .where(
                AssistantMessage.role == "assistant",
                AssistantMessage.metadata_json.contains(marker),
            )
            .order_by(AssistantMessage.created_at.asc(), AssistantMessage.id.asc())
        )

    def _find_idempotent_replay(
        self, *, user_id: str, idempotency_key: str
    ) -> PreparedStreamContext | None:
        marker = f'"idempotency_key":"{idempotency_key}"'
        user_msg = self.session.scalar(
            select(AssistantMessage)
            .where(
                AssistantMessage.user_id == user_id,
                AssistantMessage.role == "user",
                AssistantMessage.metadata_json.contains(marker),
            )
            .order_by(AssistantMessage.created_at.asc(), AssistantMessage.id.asc())
        )
        if user_msg is None:
            return None
        episode = self.session.get(AssistantEpisode, user_msg.episode_id)
        if episode is None:
            return None
        self._invalidate_recalled_anchor(episode)
        assistant = self._find_assistant_reply(user_msg.id)
        return PreparedStreamContext(
            episode_id=episode.id,
            user_message=self._to_message_response(user_msg),
            episode_summary=episode.summary,
            selected_context=self._episode_selected_context(episode),
            recent_turns=self._episode_turns(episode.id),
            has_anchor=episode.anchor_message_id is not None,
            is_replay=True,
            existing_assistant=(
                self._to_message_response(assistant) if assistant is not None else None
            ),
        )

    def _latest_active_episode(self, *, user_id: str) -> AssistantEpisode | None:
        return self.session.scalar(
            select(AssistantEpisode)
            .where(
                AssistantEpisode.user_id == user_id,
                AssistantEpisode.status == "active",
            )
            .order_by(AssistantEpisode.created_at.desc(), AssistantEpisode.id.desc())
        )

    def _can_use_film_card(self, *, user_id: str) -> bool:
        recent_assistant_rows = self.session.scalars(
            select(AssistantMessage)
            .where(
                AssistantMessage.user_id == user_id,
                AssistantMessage.role == "assistant",
            )
            .order_by(AssistantMessage.created_at.desc(), AssistantMessage.id.desc())
            .limit(FILM_COOLDOWN_TURNS)
        ).all()
        return not any(
            bool(row.message_metadata.get("rag_film_used")) for row in recent_assistant_rows
        )

    def _get_or_create_active_episode(
        self,
        *,
        user_id: str,
        now: datetime,
    ) -> AssistantEpisode:
        current = self._latest_active_episode(user_id=user_id)
        if current is not None:
            if current.turn_count > 0 and self._is_episode_stale(current, now):
                self._archive_episode(current, now=now)
            else:
                return current
        episode = AssistantEpisode(
            id=str(uuid4()),
            user_id=user_id,
            status="active",
            turn_count=0,
            created_at=now,
            updated_at=now,
        )
        self.session.add(episode)
        try:
            self.session.flush()
        except IntegrityError:
            self.session.rollback()
            current = self._latest_active_episode(user_id=user_id)
            if current is None:
                raise
            return current
        return episode

    def _ensure_active_episode(
        self,
        *,
        user_id: str,
        selected_message_id: str | None,
        now: datetime,
        schedule_compaction: Callable[[str], None] | None = None,
    ) -> AssistantEpisode:
        anchor = (
            self._resolve_selected_anchor(user_id=user_id, message_id=selected_message_id)
            if selected_message_id
            else None
        )
        current = self._latest_active_episode(user_id=user_id)
        if current is not None:
            stale = current.turn_count > 0 and self._is_episode_stale(current, now)
            anchor_changed = (
                anchor is not None
                and anchor.message_id != current.anchor_message_id
                and current.turn_count > 0
            )
            if not stale and not anchor_changed:
                if anchor is not None and anchor.message_id != current.anchor_message_id:
                    current.anchor_message_id = anchor.message_id
                    current.anchor_preview = anchor.preview
                    current.anchor_sender_role = anchor.sender_role
                    current.anchor_image_caption = anchor.image_caption
                    current.updated_at = now
                return current
            if schedule_compaction is not None:
                self._archive_episode(current, now=now, run_compaction=False)
                if current.turn_count > 0:
                    schedule_compaction(current.id)
            else:
                self._archive_episode(current, now=now)

        episode = AssistantEpisode(
            id=str(uuid4()),
            user_id=user_id,
            anchor_message_id=anchor.message_id if anchor else None,
            anchor_preview=anchor.preview if anchor else None,
            anchor_sender_role=anchor.sender_role if anchor else None,
            anchor_image_caption=anchor.image_caption if anchor else None,
            status="active",
            turn_count=0,
            created_at=now,
            updated_at=now,
        )
        self.session.add(episode)
        try:
            self.session.flush()
        except IntegrityError:
            self.session.rollback()
            current = self._latest_active_episode(user_id=user_id)
            if current is None:
                raise
            return current
        return episode

    def _is_episode_stale(self, episode: AssistantEpisode, now: datetime) -> bool:
        latest_msg_time = self.session.scalar(
            select(AssistantMessage.created_at)
            .where(
                AssistantMessage.episode_id == episode.id,
                AssistantMessage.role.in_(("user", "assistant")),
            )
            .order_by(AssistantMessage.created_at.desc())
            .limit(1)
        )
        reference = latest_msg_time or episode.updated_at or episode.created_at
        return self._as_utc(now) - self._as_utc(reference) > EPISODE_SILENCE_TIMEOUT

    def _archive_episode(
        self,
        episode: AssistantEpisode,
        *,
        now: datetime,
        run_compaction: bool = True,
    ) -> None:
        if run_compaction:
            turns = self._episode_turns(episode.id)
            if turns:
                episode.summary = self.harness.compact_episode(
                    turns,
                    previous_summary=episode.summary,
                )
        episode.status = "archived"
        episode.closed_at = now
        episode.updated_at = now

    def compact_episode_by_id(self, *, episode_id: str) -> None:
        episode = self.session.get(AssistantEpisode, episode_id)
        if episode is None:
            return
        turns = self._episode_turns(episode.id)
        if not turns:
            return
        target_turns = (
            turns[:-KEEP_RECENT_TURNS]
            if episode.status == "active" and len(turns) >= COMPACTION_TURN_THRESHOLD
            else turns
        )
        summary = self.harness.compact_episode(
            target_turns,
            previous_summary=episode.summary,
        )
        if summary:
            episode.summary = summary
            episode.updated_at = self.clock()
            self.session.commit()

    def _episode_turns(self, episode_id: str) -> list[tuple[str, str]]:
        rows = self.session.scalars(
            select(AssistantMessage)
            .where(
                AssistantMessage.episode_id == episode_id,
                AssistantMessage.role.in_(("user", "assistant")),
            )
            .order_by(AssistantMessage.created_at.asc(), AssistantMessage.id.asc())
        ).all()
        return [(row.role, row.content) for row in rows]

    def _maybe_compact_active_window(
        self,
        episode: AssistantEpisode,
        turns: list[tuple[str, str]],
        *,
        schedule_compaction: Callable[[str], None] | None = None,
    ) -> tuple[str | None, list[tuple[str, str]]]:
        if len(turns) < COMPACTION_TURN_THRESHOLD:
            return episode.summary, turns
        older = turns[:-KEEP_RECENT_TURNS]
        recent = turns[-KEEP_RECENT_TURNS:]
        if schedule_compaction is not None:
            schedule_compaction(episode.id)
            return episode.summary, recent
        episode.summary = self.harness.compact_episode(
            older,
            previous_summary=episode.summary,
        )
        return episode.summary, recent

    def _resolve_selected_anchor(self, *, user_id: str, message_id: str) -> _SelectedAnchor:
        membership = self.session.get(CoupleMember, user_id)
        message = (
            None
            if membership is None
            else self.session.scalar(
                select(Message).where(
                    Message.id == message_id,
                    Message.couple_id == membership.couple_id,
                )
            )
        )
        if message is None or message.recalled_at is not None:
            raise APIError(404, "message_not_found", "Message not found")

        type_labels = {
            "image": "[图片消息]",
            "voice": "[语音消息]",
            "video": "[视频消息]",
            "file": "[文件消息]",
        }
        duration_ms = message.message_metadata.get("duration_ms")
        if message.capsule_sealed_for(user_id):
            preview = "[情感胶囊·未拆封]"
        elif (
            message.message_type == "voice"
            and isinstance(duration_ms, (int, float))
            and duration_ms > 0
        ):
            preview = f"语音 {max(1, round(duration_ms / 1000))}″"
        else:
            preview = message.content.strip()[:160] or type_labels.get(
                message.message_type,
                "[消息]",
            )
        image_caption: str | None = None
        if message.message_type == "image":
            image_caption = self._describe_message_image(message)
        elif message.message_type == "voice":
            voice_transcript = self._transcribe_message_voice(message)
            if voice_transcript:
                image_caption = f"语音转写内容：{voice_transcript}"

        sender_role = "self" if message.sender_id == user_id else "partner"
        speaker = "我发给伴侣的消息" if sender_role == "self" else "伴侣发来的消息"
        context_lines = [f"{speaker}：{preview}"]
        if image_caption:
            if image_caption.startswith("语音转写内容："):
                context_lines.append(f"[{image_caption}]")
            else:
                context_lines.append(f"[图片客观画面描述：{image_caption}]")
        return _SelectedAnchor(
            message_id=message.id,
            preview=preview,
            sender_role=sender_role,
            context_text="\n".join(context_lines),
            image_caption=image_caption,
        )

    def _transcribe_message_voice(self, message: Message) -> str | None:
        meta = dict(message.message_metadata)
        cached = meta.get("transcript")
        if isinstance(cached, str) and cached.strip():
            return cached.strip()
        object_key = meta.get("object_key")
        if (
            not is_couple_shared_media_key(object_key, message.couple_id)
            or self.speech_provider is None
        ):
            return None
        content_type = meta.get("content_type")
        safe_type = content_type if isinstance(content_type, str) and content_type else "audio/m4a"
        try:
            if self.audio_storage is not None:
                raw_bytes = self.audio_storage.download(object_key)
            else:
                client = build_internal_s3_client(self.settings)
                obj = client.get_object(Bucket=self.settings.s3_bucket, Key=object_key)
                raw_bytes = obj["Body"].read()
            result = self.speech_provider.transcribe(raw_bytes, safe_type)
            text = (result.text if hasattr(result, "text") else result.get("text", "")).strip()
        except Exception:
            return None
        if not text:
            return None
        meta["transcript"] = text
        message.metadata_json = self._dump_meta(meta)
        self.session.flush()
        self._multimodal_safety_recheck(message.id, text=text, source="transcript")
        return text

    def _describe_message_image(self, message: Message) -> str | None:
        if not self.harness.router.has_vision_provider:
            return None
        meta = message.message_metadata
        object_key = meta.get("object_key")
        if not is_couple_shared_media_key(object_key, message.couple_id):
            return None
        content_type = meta.get("content_type")
        safe_type = content_type if isinstance(content_type, str) else "image/jpeg"
        try:
            client = build_internal_s3_client(self.settings)
            obj = client.get_object(Bucket=self.settings.s3_bucket, Key=object_key)
            raw_bytes = obj["Body"].read()
        except Exception:
            return None
        caption = self.harness.router.describe_image(raw_bytes, safe_type)
        if caption:
            self._multimodal_safety_recheck(message.id, text=caption, source="caption")
        return caption

    def _multimodal_safety_recheck(self, message_id: str, *, text: str, source: str) -> None:
        try:
            from app.monitoring.service import MonitoringService

            MonitoringService(
                self.session, self.harness, clock=self.clock
            ).on_multimodal_metadata_persisted(message_id, text=text, source=source)
        except Exception:
            pass

    @staticmethod
    def _episode_selected_context(episode: AssistantEpisode) -> str | None:
        if not episode.anchor_preview and not episode.anchor_image_caption:
            return None
        lines: list[str] = []
        if episode.anchor_preview:
            if episode.anchor_sender_role == "self":
                prefix = "我发给伴侣的消息"
            elif episode.anchor_sender_role == "partner":
                prefix = "伴侣发来的消息"
            else:
                prefix = "引用消息"
            lines.append(f"{prefix}：{episode.anchor_preview}")
        if episode.anchor_image_caption:
            if episode.anchor_image_caption.startswith("语音转写内容："):
                lines.append(f"[{episode.anchor_image_caption}]")
            else:
                lines.append(f"[图片客观画面描述：{episode.anchor_image_caption}]")
        return "\n".join(lines)

    @staticmethod
    def _dump_meta(meta: dict[str, Any]) -> str:
        return json.dumps(meta, ensure_ascii=False, separators=(",", ":"))

    @staticmethod
    def _to_episode_response(episode: AssistantEpisode) -> MaMaiEpisodeResponse:
        status_val = "archived" if episode.status == "archived" else "active"
        return MaMaiEpisodeResponse(
            id=episode.id,
            status=status_val,
            anchor_message_id=episode.anchor_message_id,
            anchor_preview=episode.anchor_preview,
            summary=episode.summary,
            turn_count=episode.turn_count,
            created_at=episode.created_at,
            updated_at=episode.updated_at,
        )

    @staticmethod
    def _to_message_response(message: AssistantMessage) -> MaMaiMessageResponse:
        meta = message.message_metadata
        role_val = message.role
        if role_val not in {"user", "assistant", "divider", "system_card"}:
            role_val = "assistant"
        quick_prompts = meta.get("quick_prompts")
        raw_signals = meta.get("signals")
        raw_table = meta.get("table")
        table_block = None
        if isinstance(raw_table, dict):
            try:
                table_block = MaMaiTableBlock.model_validate(raw_table)
            except Exception:
                table_block = None
        raw_questions = meta.get("questions")
        question_blocks: list[MaMaiQuestionBlock] = []
        if isinstance(raw_questions, list):
            for item in raw_questions:
                try:
                    question_blocks.append(MaMaiQuestionBlock.model_validate(item))
                except Exception:
                    pass
        raw_draft_cards = meta.get("draft_cards")
        draft_card_blocks: list[MaMaiDraftCard] = []
        if isinstance(raw_draft_cards, list):
            for item in raw_draft_cards:
                try:
                    draft_card_blocks.append(MaMaiDraftCard.model_validate(item))
                except Exception:
                    pass
        return MaMaiMessageResponse(
            id=message.id,
            episode_id=message.episode_id,
            role=role_val,  # type: ignore[arg-type]
            content=message.content,
            anchor_message_id=meta.get("anchor_message_id"),
            anchor_preview=meta.get("anchor_preview"),
            suggested_draft=meta.get("suggested_draft"),
            quick_prompts=quick_prompts if isinstance(quick_prompts, list) else [],
            table=table_block,
            questions=question_blocks,
            draft_cards=draft_card_blocks,
            skill_used=meta.get("skill_used"),
            safety_triggered=bool(meta.get("safety_triggered", False)),
            card_type=meta.get("card_type"),
            evaluation_id=meta.get("evaluation_id"),
            state=meta.get("state"),
            signals=raw_signals if isinstance(raw_signals, list) else [],
            created_at=message.created_at,
        )

    @staticmethod
    def _as_utc(value: datetime) -> datetime:
        if value.tzinfo is None:
            return value.replace(tzinfo=UTC)
        return value.astimezone(UTC)


def is_safety_trigger(text: str) -> bool:
    return contains_safety_risk(text)
