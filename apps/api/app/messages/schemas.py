from datetime import datetime

from pydantic import BaseModel, Field, field_validator

from app.understanding_feedback.schemas import UnderstandingFeedbackResponse


class SendMessageRequest(BaseModel):
    content: str = Field(min_length=1, max_length=5000)

    @field_validator("content")
    @classmethod
    def content_must_not_be_blank(cls, value: str) -> str:
        stripped = value.strip()
        if not stripped:
            raise ValueError("Message content must not be blank")
        return stripped


class MessageResponse(BaseModel):
    id: str
    couple_id: str
    sender_id: str
    content: str
    message_type: str
    created_at: datetime
    understanding_feedback: UnderstandingFeedbackResponse | None = None


class MessageListResponse(BaseModel):
    items: list[MessageResponse]
    next_cursor: str | None


class MessageReadResponse(BaseModel):
    message_id: str
    reader_id: str
    read_at: datetime
