from typing import Literal

from pydantic import BaseModel, Field

MediaKind = Literal["image", "video", "voice", "file"]


class MediaUploadRequest(BaseModel):
    kind: MediaKind
    content_type: str = Field(min_length=3, max_length=120)
    size_bytes: int = Field(gt=0)
    file_name: str = Field(min_length=1, max_length=200)


class MediaUploadResponse(BaseModel):
    object_key: str
    upload_url: str
    method: str
    headers: dict[str, str]
