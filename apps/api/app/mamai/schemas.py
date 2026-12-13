from __future__ import annotations

from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field, field_validator

from app.ai.schemas import (
    BilateralTranslateResponse,
    MaMaiDraftCard,
    MaMaiQuestionBlock,
    MaMaiTableBlock,
)


class MaMaiSendMessageRequest(BaseModel):
    content: str = Field(min_length=1, max_length=4000)
    selected_message_id: str | None = Field(default=None, max_length=36)
    vocal_emotion: str | None = Field(default=None, max_length=24)
    idempotency_key: str | None = Field(default=None, min_length=8, max_length=128)
    client_request_id: str | None = Field(default=None, max_length=128)

    @field_validator("content")
    @classmethod
    def strip_non_blank(cls, value: str) -> str:
        stripped = value.strip()
        if not stripped:
            raise ValueError("Message content cannot be blank")
        return stripped


class MaMaiNewTopicRequest(BaseModel):
    selected_message_id: str | None = Field(default=None, max_length=36)


class MaMaiEpisodeResponse(BaseModel):
    id: str
    status: Literal["active", "archived"]
    anchor_message_id: str | None = None
    anchor_preview: str | None = None
    summary: str | None = None
    turn_count: int
    created_at: datetime
    updated_at: datetime


class MaMaiMessageResponse(BaseModel):
    id: str
    episode_id: str
    role: Literal["user", "assistant", "divider", "system_card"]
    content: str
    anchor_message_id: str | None = None
    anchor_preview: str | None = None
    suggested_draft: str | None = None
    quick_prompts: list[str] = Field(default_factory=list)
    table: MaMaiTableBlock | None = None
    questions: list[MaMaiQuestionBlock] = Field(default_factory=list)
    draft_cards: list[MaMaiDraftCard] = Field(default_factory=list)
    skill_used: str | None = None
    safety_triggered: bool = False
    card_type: str | None = None
    evaluation_id: str | None = None
    state: str | None = None
    signals: list[str] = Field(default_factory=list)
    created_at: datetime


class BilateralTranslateRequest(BaseModel):
    content: str = Field(min_length=1, max_length=2000)
    vocal_emotion: str | None = Field(default=None, max_length=24)

    @field_validator("content")
    @classmethod
    def strip_non_blank(cls, value: str) -> str:
        stripped = value.strip()
        if not stripped:
            raise ValueError("Content cannot be blank")
        return stripped


class MaMaiPreferencesResponse(BaseModel):
    vocal_emotion_enabled: bool = True


class UpdateMaMaiPreferencesRequest(BaseModel):
    vocal_emotion_enabled: bool


class MaMaiHistoryResponse(BaseModel):
    items: list[MaMaiMessageResponse]
    active_episode: MaMaiEpisodeResponse
    quick_prompts: list[str]


class MaMaiSendMessageResponse(BaseModel):
    user_message: MaMaiMessageResponse
    assistant_message: MaMaiMessageResponse
    active_episode: MaMaiEpisodeResponse
    quick_prompts: list[str]


class MaMaiNewTopicResponse(BaseModel):
    active_episode: MaMaiEpisodeResponse
    divider_message: MaMaiMessageResponse
    quick_prompts: list[str]


class PrivateMemoryResponse(BaseModel):
    id: str
    category: str
    summary: str
    confidence: float
    last_confirmed_at: datetime
    expires_at: datetime


class PrivateMemoryListResponse(BaseModel):
    items: list[PrivateMemoryResponse]


class ClearMemoriesResponse(BaseModel):
    deleted_count: int


__all__ = [
    "BilateralTranslateRequest",
    "BilateralTranslateResponse",
    "ClearMemoriesResponse",
    "MaMaiDraftCard",
    "MaMaiEpisodeResponse",
    "MaMaiHistoryResponse",
    "MaMaiMessageResponse",
    "MaMaiNewTopicRequest",
    "MaMaiNewTopicResponse",
    "MaMaiQuestionBlock",
    "MaMaiSendMessageRequest",
    "MaMaiSendMessageResponse",
    "MaMaiTableBlock",
    "PrivateMemoryListResponse",
    "PrivateMemoryResponse",
]
