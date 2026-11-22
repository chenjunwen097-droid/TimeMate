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
    avatar_url: str | None = None
    gender: Gender | None


class CoupleResponse(BaseModel):
    id: str
    partner: CouplePartnerResponse
    created_at: datetime


class MonitoringConsentResponse(BaseModel):
    own_consent: bool
    partner_consent: bool
    monitoring_active: bool
    active_since: datetime | None = None
    status_message: str


class UpdateMonitoringConsentRequest(BaseModel):
    enabled: bool
