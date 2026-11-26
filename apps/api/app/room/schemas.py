from __future__ import annotations

from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field

RoomAtmosphere = Literal[
    "auto",
    "morning_glow",
    "sunny_afternoon",
    "sunset_blush",
    "warm_lamp",
    "rainy_night",
]
PrintSourceType = Literal["status_card", "common_memory", "manual_upload"]


class FilmFrameResponse(BaseModel):
    id: str
    source_type: PrintSourceType
    source_id: str | None = None
    photo_object_key: str
    photo_url: str
    negative_url: str | None = None
    caption: str = ""
    mood_key: str | None = None
    captured_date: str
    owner_name: str
    printed: bool = False


class FilmRollResponse(BaseModel):
    id: str
    title: str
    subtitle: str
    frames: list[FilmFrameResponse]


class DarkroomPrintResponse(BaseModel):
    id: str
    source_type: PrintSourceType
    source_id: str | None = None
    photo_url: str
    negative_url: str | None = None
    caption: str
    mood_key: str | None = None
    captured_date: str
    wall_slot_index: int
    created_by_user_id: str
    created_at: datetime


class RoomStateResponse(BaseModel):
    paired: bool
    couple_id: str | None = None
    atmosphere: RoomAtmosphere = "auto"
    copresence_enabled: bool = True
    partner_in_room: bool = False
    lamp_lit_by_user_id: str | None = None
    lamp_lit_by_nickname: str | None = None
    lamp_lit_at: datetime | None = None
    prints: list[DarkroomPrintResponse] = Field(default_factory=list)
    film_rolls: list[FilmRollResponse] = Field(default_factory=list)


class UpdateAtmosphereRequest(BaseModel):
    atmosphere: RoomAtmosphere


class UpdateRoomPreferencesRequest(BaseModel):
    room_copresence_enabled: bool


class RoomPreferencesResponse(BaseModel):
    room_copresence_enabled: bool


class LampTapResponse(BaseModel):
    lamp_lit_by_user_id: str
    lamp_lit_by_nickname: str
    lamp_lit_at: datetime
    partner_in_room: bool


class CreateDarkroomPrintRequest(BaseModel):
    source_type: PrintSourceType
    source_id: str | None = Field(default=None, max_length=64)
    photo_object_key: str = Field(min_length=1, max_length=500)
    caption: str = Field(default="", max_length=200)
    mood_key: str | None = Field(default=None, max_length=24)
    captured_date: str | None = Field(default=None, max_length=16)


class DarkroomUploadRequest(BaseModel):
    content_type: str = Field(min_length=3, max_length=120)
    size_bytes: int = Field(gt=0)
    file_name: str = Field(default="film-photo.jpg", min_length=1, max_length=200)
