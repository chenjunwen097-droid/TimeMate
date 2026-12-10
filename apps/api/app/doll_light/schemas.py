from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field

# Only the four true states are writable; miss is an event, lost/idle are
# system states, dnd is an overlay switch (see spec doll-light-v5).
DollLightStateValue = Literal["home", "out", "presleep", "sleep"]
DollLightEffectiveState = Literal["home", "out", "presleep", "sleep", "lost", "idle"]
# miss is a one-shot event, not a state: live when the partner is awake,
# stored while they are in dnd (守夜), expired after 24h unacknowledged.
DollMissStatus = Literal["live", "stored", "expired"]


class UpdateDollLightStateRequest(BaseModel):
    state: DollLightStateValue


class UpdateDollLightDndRequest(BaseModel):
    dnd_enabled: bool


class UpdateDollLightBrightnessRequest(BaseModel):
    brightness_percent: int = Field(ge=10, le=100)


class UpdateDollBindingRequest(BaseModel):
    bound: bool
    device_label: str | None = Field(default=None, max_length=64)


class MyDollLightResponse(BaseModel):
    state: DollLightStateValue | None
    dnd_enabled: bool
    brightness_percent: int
    bound: bool
    bound_at: datetime | None
    device_label: str | None
    updated_at: datetime | None
    heartbeat_at: datetime | None


class PartnerDollLightResponse(BaseModel):
    effective_state: DollLightEffectiveState
    state: DollLightStateValue | None
    bound: bool
    dnd_enabled: bool
    updated_at: datetime | None
    heartbeat_at: datetime | None


class DollMissEventResponse(BaseModel):
    id: str
    sender_user_id: str
    status: DollMissStatus
    created_at: datetime
    acknowledged_at: datetime | None


class DollMissPendingResponse(BaseModel):
    items: list[DollMissEventResponse]
