from __future__ import annotations

from pydantic import BaseModel, Field


class MaMaiTableBlock(BaseModel):
    headers: list[str] = Field(min_length=2, max_length=5)
    rows: list[list[str]] = Field(min_length=1, max_length=8)


class MaMaiQuestionBlock(BaseModel):
    id: str = Field(min_length=1, max_length=64)
    title: str = Field(min_length=1, max_length=200)
    allow_multiple: bool = False
    options: list[str] = Field(min_length=2, max_length=6)
    other_placeholder: str = "其他（自己简单写两句）"


class MaMaiDraftCard(BaseModel):
    label: str = Field(min_length=1, max_length=32)
    text: str = Field(min_length=2, max_length=300)


class BilateralTranslateResponse(BaseModel):
    original: str
    emotion_detected: str
    gentle_draft: str
    empathy_draft: str
