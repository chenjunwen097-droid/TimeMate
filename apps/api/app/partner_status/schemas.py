from datetime import datetime
from typing import Literal

from pydantic import BaseModel

PartnerStatusKind = Literal["available", "cool_down", "unavailable", "reply_by"]


class SetPartnerStatusRequest(BaseModel):
    kind: PartnerStatusKind
    expires_at: datetime | None = None


class PartnerStatusResponse(BaseModel):
    user_id: str
    kind: PartnerStatusKind
    created_at: datetime
    expires_at: datetime


class PartnerStatusCollectionResponse(BaseModel):
    mine: PartnerStatusResponse | None
    partner: PartnerStatusResponse | None
