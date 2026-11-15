from datetime import datetime

from pydantic import BaseModel, Field


class CoupleInvitationResponse(BaseModel):
    id: str
    code: str
    expires_at: datetime
    created_at: datetime


class BindCoupleRequest(BaseModel):
    code: str = Field(pattern=r"^\d{6}$")


class CouplePartnerResponse(BaseModel):
    id: str
    email: str


class CoupleResponse(BaseModel):
    id: str
    partner: CouplePartnerResponse
    created_at: datetime
