from datetime import datetime

from pydantic import BaseModel, Field

from app.auth.schemas import AvatarKey, Gender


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
    nickname: str
    avatar_key: AvatarKey
    gender: Gender | None


class CoupleResponse(BaseModel):
    id: str
    partner: CouplePartnerResponse
    created_at: datetime
