from typing import Annotated

from fastapi import APIRouter, Query, Request, Response, status

from app.auth.dependencies import CurrentUser, SessionDependency
from app.common_memories.schemas import (
    CapsuleStateRequest,
    CommonMemoryCollectionResponse,
    CommonMemoryResponse,
    MemoryFavoriteRequest,
    MemoryFilter,
    MemoryKind,
)
from app.common_memories.service import CommonMemoryService

router = APIRouter(prefix="/common-memories", tags=["common-memories"])


@router.get("", response_model=CommonMemoryCollectionResponse)
def list_common_memories(
    user: CurrentUser,
    session: SessionDependency,
    request: Request,
    filter_by: Annotated[MemoryFilter, Query(alias="filter")] = "all",
    limit: Annotated[int, Query(ge=1, le=200)] = 100,
    cursor: str | None = None,
) -> CommonMemoryCollectionResponse:
    items, next_cursor = CommonMemoryService(
        session,
        request.app.state.memory_clock,
        media_storage=request.app.state.media_storage,
    ).list(user_id=user.id, filter_by=filter_by, limit=limit, cursor=cursor)
    return CommonMemoryCollectionResponse(items=items, next_cursor=next_cursor)


@router.patch("/{kind}/{source_id}/favorite", response_model=CommonMemoryResponse)
def favorite_common_memory(
    kind: MemoryKind,
    source_id: str,
    payload: MemoryFavoriteRequest,
    user: CurrentUser,
    session: SessionDependency,
    request: Request,
) -> CommonMemoryResponse:
    return CommonMemoryService(
        session,
        request.app.state.memory_clock,
        media_storage=request.app.state.media_storage,
    ).set_favorite(
        user_id=user.id,
        kind=kind,
        source_id=source_id,
        favorite=payload.favorite,
    )


@router.delete("/{kind}/{source_id}", status_code=status.HTTP_204_NO_CONTENT)
def remove_common_memory(
    kind: MemoryKind,
    source_id: str,
    user: CurrentUser,
    session: SessionDependency,
    request: Request,
) -> Response:
    CommonMemoryService(
        session,
        request.app.state.memory_clock,
    ).remove(user_id=user.id, kind=kind, source_id=source_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.patch("/capsule/{source_id}/state", response_model=CommonMemoryResponse)
def update_capsule_state(
    source_id: str,
    payload: CapsuleStateRequest,
    user: CurrentUser,
    session: SessionDependency,
    request: Request,
) -> CommonMemoryResponse:
    return CommonMemoryService(
        session,
        request.app.state.memory_clock,
        media_storage=request.app.state.media_storage,
    ).set_capsule_state(
        user_id=user.id,
        source_id=source_id,
        opened=payload.opened,
        archived=payload.archived,
    )
