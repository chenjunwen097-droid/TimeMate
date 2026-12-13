from datetime import datetime
from typing import Any, Literal

from pydantic import BaseModel, Field

from app.auth.schemas import AvatarKey

MemoryKind = Literal["status", "capsule", "message"]
MemoryFilter = Literal["all", "status", "capsule", "favorite"]


class CommonMemoryResponse(BaseModel):
    id: str
    source_id: str
    kind: MemoryKind
    title: str
    body: str
    owner_id: str
    owner_name: str
    owner_avatar_key: AvatarKey
    created_at: datetime
    favorite: bool
    has_photo: bool = False
    media: dict[str, Any] | None = None
    # B8: capsule state. capsule_opened_at is only populated for the
    # recipient; the sender gets booleans only (weak receipt).
    capsule_opened: bool = False
    capsule_opened_at: datetime | None = None
    capsule_archived: bool = False


class CommonMemoryCollectionResponse(BaseModel):
    items: list[CommonMemoryResponse] = Field(default_factory=list)
    next_cursor: str | None = None


class MemoryFavoriteRequest(BaseModel):
    favorite: bool = True


class CapsuleStateRequest(BaseModel):
    opened: bool | None = None
    archived: bool | None = None
