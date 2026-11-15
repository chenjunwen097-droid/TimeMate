from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

from app.providers.text_analysis import ExpressionDrafts, ReflectionAnalysis


class CreatePrivateVentRequest(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)

    text: str = Field(min_length=1, max_length=5000)


class PrivateVentResponse(BaseModel):
    id: str
    source_text: str
    analysis: ReflectionAnalysis
    drafts: ExpressionDrafts
    created_at: datetime
    expires_at: datetime
    input_mode: Literal["text", "audio"] = "text"
    transcript: str | None = None


class CreateAudioUploadRequest(BaseModel):
    content_type: Literal[
        "audio/aac",
        "audio/m4a",
        "audio/mp4",
        "audio/mpeg",
        "audio/wav",
        "audio/webm",
        "audio/x-wav",
    ]
    size_bytes: int = Field(ge=1, le=20 * 1024 * 1024)


class AudioUploadTargetResponse(BaseModel):
    attempt_id: str
    upload_url: str
    method: str
    headers: dict[str, str]
    expires_at: datetime
