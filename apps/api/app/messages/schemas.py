from datetime import datetime
from typing import Any, Literal

from pydantic import BaseModel, Field, field_validator, model_validator

from app.understanding_feedback.schemas import UnderstandingFeedbackResponse

MessageType = Literal["text", "capsule", "image", "file", "sticker", "voice", "video"]


class SendMessageRequest(BaseModel):
    content: str = Field(default="", max_length=5000)
    message_type: MessageType = "text"
    metadata: dict[str, Any] = Field(default_factory=dict)
    reply_to_id: str | None = None

    @field_validator("content")
    @classmethod
    def content_must_not_be_blank(cls, value: str) -> str:
        return value.strip()

    @model_validator(mode="after")
    def validate_message_content(self) -> "SendMessageRequest":
        if self.message_type in {"text", "capsule"} and not self.content:
            raise ValueError("Text and capsule messages must not be blank")
        if self.message_type == "capsule" and (
            self.metadata.get("source") != "voice"
            or not isinstance(self.metadata.get("duration_ms"), int)
            or self.metadata["duration_ms"] <= 0
        ):
            raise ValueError("Emotion Capsules require a recorded voice source")
        if self.message_type not in {"text", "capsule", "sticker"} and not self.metadata:
            raise ValueError("Attachment messages require metadata")
        return self


class EditMessageRequest(BaseModel):
    content: str = Field(min_length=1, max_length=5000)

    @field_validator("content")
    @classmethod
    def content_must_not_be_blank(cls, value: str) -> str:
        stripped = value.strip()
        if not stripped:
            raise ValueError("Message content must not be blank")
        return stripped


class FavoriteMessageRequest(BaseModel):
    favorite: bool = True


class MessageReplyPreview(BaseModel):
    id: str
    sender_id: str
    content: str
    message_type: str
    recalled_at: datetime | None = None
    capsule_opened: bool = False


class MessageResponse(BaseModel):
    id: str
    couple_id: str
    sender_id: str
    content: str
    message_type: str
    metadata: dict[str, Any] = Field(default_factory=dict)
    reply_to: MessageReplyPreview | None = None
    favorite: bool = False
    # Capsule secrecy: opened is a boolean weak receipt for the sender;
    # sealed means this viewer is the recipient and has not unsealed yet,
    # so content/metadata carry no text or voice URL.
    capsule_opened: bool = False
    capsule_sealed: bool = False
    created_at: datetime
    edited_at: datetime | None = None
    recalled_at: datetime | None = None
    understanding_feedback: UnderstandingFeedbackResponse | None = None


class MessageListResponse(BaseModel):
    items: list[MessageResponse]
    next_cursor: str | None


class ChatSummaryResponse(BaseModel):
    latest: MessageResponse | None
    unread_count: int


class BatchReadRequest(BaseModel):
    message_ids: list[str] = Field(default_factory=list, max_length=200)


class BatchReadResponse(BaseModel):
    marked_message_ids: list[str] = Field(default_factory=list)


class MessageReadResponse(BaseModel):
    message_id: str
    reader_id: str
    read_at: datetime


class MessageTranscriptResponse(BaseModel):
    message_id: str
    transcript: str
