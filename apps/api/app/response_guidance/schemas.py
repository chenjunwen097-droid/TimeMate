from pydantic import BaseModel, ConfigDict, Field

from app.providers.text_analysis import (
    ResponseDraftCheck,
    ResponseGuidanceContext,
    ResponseGuidanceTips,
)


class ResponseGuidanceResponse(BaseModel):
    source_message_id: str
    guidance: ResponseGuidanceTips
    context: ResponseGuidanceContext


class CheckResponseDraftRequest(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)

    draft: str = Field(min_length=1, max_length=5000)


__all__ = [
    "CheckResponseDraftRequest",
    "ResponseDraftCheck",
    "ResponseGuidanceResponse",
]
