from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field, field_validator


class RegisterPushDeviceRequest(BaseModel):
    registration_id: str = Field(min_length=1, max_length=128)
    platform: Literal["android", "ios"] = "android"

    @field_validator("registration_id")
    @classmethod
    def _strip_registration_id(cls, value: str) -> str:
        stripped = value.strip()
        if not stripped:
            raise ValueError("registration_id must not be blank")
        return stripped


class PushDeviceResponse(BaseModel):
    id: str
    registration_id: str
    platform: str
    enabled: bool
    created_at: datetime
    updated_at: datetime
