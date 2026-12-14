from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field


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


class SpeechTranscriptResponse(BaseModel):
    transcript: str
    vocal_emotion: str | None = None
