from __future__ import annotations

import re
from datetime import date, datetime

from pydantic import BaseModel, ConfigDict, Field, field_validator

_DATE_RE = re.compile(r"^\d{4}-\d{2}-\d{2}$")


def _normalize_optional_text(value: str | None) -> str | None:
    if value is None:
        return None
    stripped = value.strip()
    return stripped or None


def _validate_date(value: str | None) -> str | None:
    if value is None:
        return None
    stripped = value.strip()
    if not _DATE_RE.fullmatch(stripped):
        raise ValueError("entry_date must be YYYY-MM-DD")
    try:
        date.fromisoformat(stripped)
    except ValueError as exc:
        raise ValueError("entry_date must be a real calendar date") from exc
    return stripped


class CreateDiaryRequest(BaseModel):
    entry_date: str | None = Field(default=None, min_length=10, max_length=10)
    title: str | None = Field(default=None, max_length=120)
    mood: str | None = Field(default=None, max_length=32)
    content: str = Field(min_length=1, max_length=10000)

    @field_validator("entry_date")
    @classmethod
    def check_entry_date(cls, value: str | None) -> str | None:
        return _validate_date(value)

    @field_validator("title", "mood")
    @classmethod
    def normalize_optional(cls, value: str | None) -> str | None:
        return _normalize_optional_text(value)

    @field_validator("content")
    @classmethod
    def check_content(cls, value: str) -> str:
        stripped = value.strip()
        if not stripped:
            raise ValueError("Diary content cannot be blank")
        return stripped


class UpdateDiaryRequest(BaseModel):
    entry_date: str | None = Field(default=None, min_length=10, max_length=10)
    title: str | None = Field(default=None, max_length=120)
    mood: str | None = Field(default=None, max_length=32)
    content: str | None = Field(default=None, min_length=1, max_length=10000)

    @field_validator("entry_date")
    @classmethod
    def check_entry_date(cls, value: str | None) -> str | None:
        return _validate_date(value)

    @field_validator("title", "mood")
    @classmethod
    def normalize_optional(cls, value: str | None) -> str | None:
        return _normalize_optional_text(value)

    @field_validator("content")
    @classmethod
    def check_content(cls, value: str | None) -> str | None:
        if value is None:
            return None
        stripped = value.strip()
        if not stripped:
            raise ValueError("Diary content cannot be blank")
        return stripped


class DiaryResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    entry_date: str
    title: str | None
    mood: str | None
    content: str
    created_at: datetime
    updated_at: datetime


class DiaryListResponse(BaseModel):
    items: list[DiaryResponse]
    next_cursor: str | None = None
