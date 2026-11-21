from __future__ import annotations

from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, model_validator

CommunicationState = Literal["normal", "warning", "conflict", "high_risk"]


class SentinelEvaluation(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)

    state: CommunicationState
    confidence: float = Field(ge=0.0, le=1.0)
    signals: list[str] = Field(default_factory=list, max_length=8)
    rolling_summary: str = Field(min_length=1, max_length=300)
    should_notify: bool = False


class ConflictPerspective(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)

    emotional_expression: str = Field(min_length=1, max_length=600)
    position: str = Field(min_length=1, max_length=600)
    underlying_need: str = Field(min_length=1, max_length=600)


class ConflictAnalysisBody(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)

    summary: str = Field(min_length=1, max_length=1000)
    requester_perspective: ConflictPerspective
    partner_perspective: ConflictPerspective
    possible_misunderstandings: list[str] = Field(min_length=1, max_length=5)
    recommendations: list[str] = Field(min_length=2, max_length=3)

    @model_validator(mode="after")
    def recommendations_must_be_distinct(self) -> ConflictAnalysisBody:
        if len(set(self.recommendations)) < 2:
            raise ValueError("Recommendations must include at least two distinct options")
        return self


class RelationshipEvaluationResponse(BaseModel):
    id: str
    state: str
    confidence: float
    signals: list[str]
    rolling_summary: str
    should_notify: bool
    notified_at: datetime | None = None
    window_start_at: datetime
    window_end_at: datetime
    rounds_analyzed: int
    evaluated_at: datetime


class RelationshipEvaluationListResponse(BaseModel):
    items: list[RelationshipEvaluationResponse]


class CreateConflictAnalysisRequest(BaseModel):
    evaluation_id: str | None = Field(default=None, max_length=36)


class ConflictAnalysisResponse(BaseModel):
    id: str
    evaluation_id: str | None = None
    sufficient_evidence: bool
    evidence_gap_reason: str | None = None
    analysis: ConflictAnalysisBody | None = None
    created_at: datetime
    expires_at: datetime


class ConflictAnalysisListResponse(BaseModel):
    items: list[ConflictAnalysisResponse]
