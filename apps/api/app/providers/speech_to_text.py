from typing import Protocol

from pydantic import BaseModel, ConfigDict, Field


class TranscriptResult(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)

    text: str = Field(min_length=1, max_length=10000)


class SpeechToTextProvider(Protocol):
    def transcribe(self, audio: bytes, content_type: str) -> TranscriptResult: ...


class LocalSpeechToTextProvider:
    def transcribe(self, _audio: bytes, _content_type: str) -> TranscriptResult:
        return TranscriptResult(
            text="今天等消息的时候，我有一点失落，也想告诉对方我需要一个大概的回复时间。"
        )
