from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field

from app.auth.schemas import AvatarKey

StatusCardEmotion = Literal[
    "joy",
    "excited",
    "missing",
    "calm",
    "expecting",
    "cozy",
    "tired",
    "sad",
    "heartbroken",
    "anxious",
    "angry",
    "confused",
    "understood",
    "other",
]


class PublishStatusCardRequest(BaseModel):
    emotion: StatusCardEmotion
    note: str = Field(default="", max_length=120)
    has_photo: bool = False
    photo_object_key: str | None = None


class StatusCardResponse(BaseModel):
    id: str
    owner_id: str
    owner_name: str
    owner_avatar_key: AvatarKey
    owner_avatar_url: str | None = None
    emotion: StatusCardEmotion
    note: str
    has_photo: bool
    photo_url: str | None = None
    published_at: datetime
    expires_at: datetime


class StatusCardCollectionResponse(BaseModel):
    mine: StatusCardResponse | None
    partner: StatusCardResponse | None
    memories: list[StatusCardResponse]
