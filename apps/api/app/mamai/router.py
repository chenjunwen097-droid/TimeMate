from __future__ import annotations

import json
from collections.abc import Callable, Iterator
from typing import Any

from fastapi import APIRouter, BackgroundTasks, Header, Query, Request, Response, status
from fastapi.responses import StreamingResponse

from app.ai.harness import MaMaiHarness, MaMaiReplyResult
from app.auth.dependencies import CurrentUser, SessionDependency
from app.mamai.schemas import (
    BilateralTranslateRequest,
    BilateralTranslateResponse,
    ClearMemoriesResponse,
    MaMaiHistoryResponse,
    MaMaiNewTopicRequest,
    MaMaiNewTopicResponse,
    MaMaiPreferencesResponse,
    MaMaiSendMessageRequest,
    MaMaiSendMessageResponse,
    PrivateMemoryListResponse,
    UpdateMaMaiPreferencesRequest,
)
from app.mamai.service import MaMaiService

router = APIRouter(prefix="/mamai", tags=["mamai"])


def _service(session, request: Request) -> MaMaiService:
    harness: MaMaiHarness = request.app.state.ai_harness
    settings = request.app.state.settings
    clock = getattr(request.app.state, "mamai_clock", None)
    return MaMaiService(
        session,
        settings,
        harness,
        clock=clock,
        audio_storage=getattr(request.app.state, "private_audio_storage", None),
        speech_provider=getattr(request.app.state, "speech_to_text_provider", None),
    )


def _sse_event(event_name: str, payload: dict[str, Any]) -> str:
    data = json.dumps(payload, ensure_ascii=False, separators=(",", ":"))
    return f"event: {event_name}\ndata: {data}\n\n"


def _compaction_scheduler(
    request: Request,
    background_tasks: BackgroundTasks,
) -> Callable[[str], None]:
    session_factory = request.app.state.session_factory
    settings = request.app.state.settings
    harness: MaMaiHarness = request.app.state.ai_harness
    clock = getattr(request.app.state, "mamai_clock", None)

    def _run_compaction(episode_id: str) -> None:
        with session_factory() as bg_session:
            MaMaiService(bg_session, settings, harness, clock=clock).compact_episode_by_id(
                episode_id=episode_id
            )

    def _schedule(episode_id: str) -> None:
        background_tasks.add_task(_run_compaction, episode_id)

    return _schedule


@router.get("/messages", response_model=MaMaiHistoryResponse)
def get_mamai_history(
    user: CurrentUser,
    session: SessionDependency,
    request: Request,
    limit: int = Query(default=60, ge=1, le=200),
) -> MaMaiHistoryResponse:
    return _service(session, request).get_history(user_id=user.id, limit=limit)


@router.post("/episodes/new", response_model=MaMaiNewTopicResponse)
def start_new_mamai_topic(
    user: CurrentUser,
    session: SessionDependency,
    request: Request,
    background_tasks: BackgroundTasks,
    payload: MaMaiNewTopicRequest | None = None,
) -> MaMaiNewTopicResponse:
    selected_id = payload.selected_message_id if payload else None
    return _service(session, request).start_new_topic(
        user_id=user.id,
        selected_message_id=selected_id,
        schedule_compaction=_compaction_scheduler(request, background_tasks),
    )


@router.post("/messages", response_model=MaMaiSendMessageResponse)
def send_mamai_message(
    payload: MaMaiSendMessageRequest,
    user: CurrentUser,
    session: SessionDependency,
    request: Request,
    idempotency_key: str | None = Header(default=None, alias="Idempotency-Key"),
) -> MaMaiSendMessageResponse:
    return _service(session, request).send_message(
        user_id=user.id,
        content=payload.content,
        selected_message_id=payload.selected_message_id,
        vocal_emotion=payload.vocal_emotion,
        idempotency_key=idempotency_key or payload.idempotency_key,
        client_request_id=payload.client_request_id,
    )


@router.post("/messages/stream")
def stream_mamai_message(
    payload: MaMaiSendMessageRequest,
    user: CurrentUser,
    session: SessionDependency,
    request: Request,
    idempotency_key: str | None = Header(default=None, alias="Idempotency-Key"),
) -> StreamingResponse:
    service = _service(session, request)
    prepared = service.prepare_stream_message(
        user_id=user.id,
        content=payload.content,
        selected_message_id=payload.selected_message_id,
        vocal_emotion=payload.vocal_emotion,
        idempotency_key=idempotency_key or payload.idempotency_key,
        client_request_id=payload.client_request_id,
    )
    harness: MaMaiHarness = request.app.state.ai_harness
    settings = request.app.state.settings
    session_factory = request.app.state.session_factory
    clock = getattr(request.app.state, "mamai_clock", None)

    def _event_stream() -> Iterator[str]:
        if prepared.replay_response is not None:
            yield _sse_event(
                "meta",
                {
                    "episode_id": prepared.episode_id,
                    "user_message": prepared.user_message.model_dump(mode="json"),
                },
            )
            yield _sse_event("done", prepared.replay_response.model_dump(mode="json"))
            return
        yield _sse_event(
            "meta",
            {
                "episode_id": prepared.episode_id,
                "user_message": prepared.user_message.model_dump(mode="json"),
            },
        )
        if prepared.existing_assistant is not None:
            yield _sse_event("delta", {"text": prepared.existing_assistant.content})
            with session_factory() as finalize_session:
                done_response = MaMaiService(
                    finalize_session, settings, harness, clock=clock
                ).finalize_stream_message(
                    user_id=user.id,
                    episode_id=prepared.episode_id,
                    user_message=prepared.user_message,
                    assistant_text=prepared.existing_assistant.content,
                    skill_used=prepared.existing_assistant.skill_used or "mamai-chat",
                    provider_used="idempotent-replay",
                    safety_triggered=prepared.existing_assistant.safety_triggered,
                    has_anchor=prepared.has_anchor,
                )
            yield _sse_event("done", done_response.model_dump(mode="json"))
            return
        rich_blocks_out: dict[str, Any] = {}
        skill_used, chunks = harness.stream_mamai_chat(
            user_input=payload.content,
            episode_summary=prepared.episode_summary,
            memory_items=prepared.memory_items,
            selected_context=prepared.selected_context,
            recent_turns=prepared.recent_turns,
            allow_film=prepared.allow_film,
            pre_retrieved_cards=prepared.rag_cards,
            rich_blocks_out=rich_blocks_out,
            vocal_emotion=prepared.vocal_emotion,
        )
        collected: list[str] = []
        for delta in chunks:
            if delta:
                collected.append(delta)
                yield _sse_event("delta", {"text": delta})

        full_text = "".join(collected)
        reply_override: MaMaiReplyResult | None = rich_blocks_out.get("reply_override")
        if reply_override is None and (
            rich_blocks_out.get("table") is not None
            or rich_blocks_out.get("questions")
            or rich_blocks_out.get("draft_cards")
        ):
            reply_override = MaMaiReplyResult(
                content=full_text,
                skill=skill_used,
                provider="stream",
                suggested_draft=harness._extract_suggested_draft(full_text),
                quick_prompts=harness.suggest_prompts(has_anchor=prepared.has_anchor),
                table=rich_blocks_out.get("table"),
                questions=list(rich_blocks_out.get("questions") or []),
                draft_cards=list(rich_blocks_out.get("draft_cards") or []),
            )
        used_live_rag = harness.router.has_live_provider and skill_used != "safety-support"
        rag_card_ids = [card.id for card in prepared.rag_cards] if used_live_rag else []
        rag_film_used = (
            any(card.category == "film" for card in prepared.rag_cards) if used_live_rag else False
        )
        with session_factory() as finalize_session:
            done_response = MaMaiService(
                finalize_session,
                settings,
                harness,
                clock=clock,
                audio_storage=getattr(request.app.state, "private_audio_storage", None),
                speech_provider=getattr(request.app.state, "speech_to_text_provider", None),
            ).finalize_stream_message(
                user_id=user.id,
                episode_id=prepared.episode_id,
                user_message=prepared.user_message,
                assistant_text=full_text,
                skill_used=skill_used,
                provider_used="stream",
                safety_triggered=skill_used == "safety-support",
                has_anchor=prepared.has_anchor,
                reply_override=reply_override,
                rag_card_ids=rag_card_ids,
                rag_film_used=rag_film_used,
            )
        yield _sse_event("done", done_response.model_dump(mode="json"))

    return StreamingResponse(
        _event_stream(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "X-Accel-Buffering": "no",
        },
    )


@router.get("/memories", response_model=PrivateMemoryListResponse)
def list_private_memories(
    user: CurrentUser,
    session: SessionDependency,
    request: Request,
) -> PrivateMemoryListResponse:
    return _service(session, request).list_private_memories(user_id=user.id)


@router.delete("/memories/{memory_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_private_memory(
    memory_id: str,
    user: CurrentUser,
    session: SessionDependency,
    request: Request,
) -> Response:
    _service(session, request).delete_private_memory(user_id=user.id, memory_id=memory_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.delete("/memories", response_model=ClearMemoriesResponse)
def clear_private_memories(
    user: CurrentUser,
    session: SessionDependency,
    request: Request,
) -> ClearMemoriesResponse:
    deleted = _service(session, request).clear_private_memories(user_id=user.id)
    return ClearMemoriesResponse(deleted_count=deleted)


@router.get("/preferences", response_model=MaMaiPreferencesResponse)
def get_mamai_preferences(
    user: CurrentUser,
    session: SessionDependency,
    request: Request,
) -> MaMaiPreferencesResponse:
    return _service(session, request).get_preferences(user_id=user.id)


@router.put("/preferences", response_model=MaMaiPreferencesResponse)
def update_mamai_preferences(
    payload: UpdateMaMaiPreferencesRequest,
    user: CurrentUser,
    session: SessionDependency,
    request: Request,
) -> MaMaiPreferencesResponse:
    return _service(session, request).update_preferences(
        user_id=user.id,
        vocal_emotion_enabled=payload.vocal_emotion_enabled,
    )


@router.post("/bilateral-translate", response_model=BilateralTranslateResponse)
def translate_bilateral_message(
    payload: BilateralTranslateRequest,
    user: CurrentUser,
    session: SessionDependency,
    request: Request,
) -> BilateralTranslateResponse:
    return _service(session, request).translate_bilateral_message(
        user_id=user.id,
        content=payload.content,
        vocal_emotion=payload.vocal_emotion,
    )
