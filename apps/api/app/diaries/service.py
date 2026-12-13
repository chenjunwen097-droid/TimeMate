from __future__ import annotations

from datetime import UTC, datetime
from uuid import uuid4

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.diaries.schemas import CreateDiaryRequest, DiaryResponse, UpdateDiaryRequest
from app.errors import APIError
from app.models.diary import Diary


class DiaryService:
    """Private user-only diary storage; never joins couples or monitoring."""

    def __init__(self, session: Session) -> None:
        self.session = session

    def list_diaries(
        self, *, user_id: str, limit: int = 100, cursor: str | None = None
    ) -> tuple[list[DiaryResponse], str | None]:
        bounded = max(1, min(limit, 200))
        offset = 0
        if cursor is not None:
            try:
                offset = max(0, int(cursor))
            except ValueError as exc:
                raise APIError(422, "invalid_cursor", "Diary cursor is invalid") from exc
        rows = self.session.scalars(
            select(Diary)
            .where(Diary.user_id == user_id)
            .order_by(Diary.entry_date.desc(), Diary.created_at.desc(), Diary.id.desc())
            .offset(offset)
            .limit(bounded + 1)
        ).all()
        has_more = len(rows) > bounded
        items = [self._to_response(row) for row in rows[:bounded]]
        return items, (str(offset + bounded) if has_more else None)

    def create_diary(self, *, user_id: str, payload: CreateDiaryRequest) -> DiaryResponse:
        now = datetime.now(UTC)
        entry_date = payload.entry_date or now.date().isoformat()
        row = Diary(
            id=str(uuid4()),
            user_id=user_id,
            entry_date=entry_date,
            title=payload.title,
            mood=payload.mood,
            content=payload.content,
            created_at=now,
            updated_at=now,
        )
        self.session.add(row)
        self.session.commit()
        self.session.refresh(row)
        return self._to_response(row)

    def update_diary(
        self,
        *,
        user_id: str,
        diary_id: str,
        payload: UpdateDiaryRequest,
    ) -> DiaryResponse:
        row = self._owned_diary(user_id=user_id, diary_id=diary_id)
        changes = payload.model_dump(exclude_unset=True)
        if "entry_date" in changes and changes["entry_date"] is not None:
            row.entry_date = changes["entry_date"]
        if "title" in changes:
            row.title = changes["title"]
        if "mood" in changes:
            row.mood = changes["mood"]
        if "content" in changes and changes["content"] is not None:
            row.content = changes["content"]
        row.updated_at = datetime.now(UTC)
        self.session.commit()
        self.session.refresh(row)
        return self._to_response(row)

    def delete_diary(self, *, user_id: str, diary_id: str) -> None:
        row = self._owned_diary(user_id=user_id, diary_id=diary_id)
        self.session.delete(row)
        self.session.commit()

    def _owned_diary(self, *, user_id: str, diary_id: str) -> Diary:
        row = self.session.scalar(
            select(Diary).where(Diary.id == diary_id, Diary.user_id == user_id)
        )
        if row is None:
            raise APIError(404, "diary_not_found", "Diary entry was not found")
        return row

    @staticmethod
    def _to_response(row: Diary) -> DiaryResponse:
        created = row.created_at
        updated = row.updated_at
        if created.tzinfo is None:
            created = created.replace(tzinfo=UTC)
        if updated.tzinfo is None:
            updated = updated.replace(tzinfo=UTC)
        return DiaryResponse(
            id=row.id,
            entry_date=row.entry_date,
            title=row.title,
            mood=row.mood,
            content=row.content,
            created_at=created.astimezone(UTC),
            updated_at=updated.astimezone(UTC),
        )
