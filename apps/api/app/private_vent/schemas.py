from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field

from app.providers.text_analysis import ExpressionDrafts, ReflectionAnalysis


class CreatePrivateVentRequest(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)

    text: str = Field(min_length=1, max_length=5000)


class PrivateVentResponse(BaseModel):
    id: str
    source_text: str
    analysis: ReflectionAnalysis
    drafts: ExpressionDrafts
    created_at: datetime
    expires_at: datetime
