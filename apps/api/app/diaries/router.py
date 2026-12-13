from typing import Annotated

from fastapi import APIRouter, Query, Response, status

from app.auth.dependencies import CurrentUser, SessionDependency
from app.diaries.schemas import (
    CreateDiaryRequest,
    DiaryListResponse,
    DiaryResponse,
    UpdateDiaryRequest,
)
from app.diaries.service import DiaryService

router = APIRouter(prefix="/diaries", tags=["diaries"])


@router.get("", response_model=DiaryListResponse)
def list_diaries(
    user: CurrentUser,
    session: SessionDependency,
    limit: Annotated[int, Query(ge=1, le=200)] = 100,
    cursor: str | None = None,
) -> DiaryListResponse:
    items, next_cursor = DiaryService(session).list_diaries(
        user_id=user.id, limit=limit, cursor=cursor
    )
    return DiaryListResponse(items=items, next_cursor=next_cursor)


@router.post("", response_model=DiaryResponse, status_code=status.HTTP_201_CREATED)
def create_diary(
    payload: CreateDiaryRequest,
    user: CurrentUser,
    session: SessionDependency,
) -> DiaryResponse:
    return DiaryService(session).create_diary(user_id=user.id, payload=payload)


@router.patch("/{diary_id}", response_model=DiaryResponse)
def update_diary(
    diary_id: str,
    payload: UpdateDiaryRequest,
    user: CurrentUser,
    session: SessionDependency,
) -> DiaryResponse:
    return DiaryService(session).update_diary(
        user_id=user.id,
        diary_id=diary_id,
        payload=payload,
    )


@router.delete("/{diary_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_diary(
    diary_id: str,
    user: CurrentUser,
    session: SessionDependency,
) -> Response:
    DiaryService(session).delete_diary(user_id=user.id, diary_id=diary_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)
