from __future__ import annotations

from typing import Annotated

from fastapi import APIRouter, Query, Request

from app.ai.harness import MaMaiHarness
from app.auth.dependencies import CurrentUser, SessionDependency
from app.monitoring.schemas import (
    ConflictAnalysisListResponse,
    ConflictAnalysisResponse,
    CreateConflictAnalysisRequest,
    RelationshipEvaluationListResponse,
)
from app.monitoring.service import MonitoringService

router = APIRouter(prefix="/monitoring", tags=["monitoring"])


def _service(session, request: Request) -> MonitoringService:
    harness: MaMaiHarness = request.app.state.ai_harness
    clock = getattr(request.app.state, "monitoring_clock", None)
    return MonitoringService(session, harness, clock=clock)


@router.get("/evaluations", response_model=RelationshipEvaluationListResponse)
def list_relationship_evaluations(
    user: CurrentUser,
    session: SessionDependency,
    request: Request,
    limit: Annotated[int, Query(ge=1, le=100)] = 50,
) -> RelationshipEvaluationListResponse:
    return _service(session, request).list_evaluations(user_id=user.id, limit=limit)


@router.post("/conflict-analyses", response_model=ConflictAnalysisResponse)
def request_conflict_analysis(
    user: CurrentUser,
    session: SessionDependency,
    request: Request,
    payload: CreateConflictAnalysisRequest | None = None,
) -> ConflictAnalysisResponse:
    evaluation_id = payload.evaluation_id if payload else None
    return _service(session, request).request_conflict_analysis(
        user_id=user.id,
        evaluation_id=evaluation_id,
    )


@router.get("/conflict-analyses", response_model=ConflictAnalysisListResponse)
def list_conflict_analyses(
    user: CurrentUser,
    session: SessionDependency,
    request: Request,
    limit: Annotated[int, Query(ge=1, le=100)] = 20,
) -> ConflictAnalysisListResponse:
    return _service(session, request).list_conflict_analyses(user_id=user.id, limit=limit)


@router.get("/conflict-analyses/{analysis_id}", response_model=ConflictAnalysisResponse)
def get_conflict_analysis(
    analysis_id: str,
    user: CurrentUser,
    session: SessionDependency,
    request: Request,
) -> ConflictAnalysisResponse:
    return _service(session, request).get_conflict_analysis(
        user_id=user.id,
        analysis_id=analysis_id,
    )
