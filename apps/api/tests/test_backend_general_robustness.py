from datetime import UTC, datetime, timedelta

import pytest
from app import models  # noqa: F401
from app.common_memories.service import CommonMemoryService
from app.db import Base
from app.diaries.schemas import CreateDiaryRequest
from app.diaries.service import DiaryService
from app.media.router import sanitize_file_stem
from app.models import Couple, CoupleMember, Diary, Message, User
from app.models.doll_light import DollMissEvent
from app.models.knowledge_card import KnowledgeCard
from pydantic import ValidationError
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

T0 = datetime(2026, 12, 11, 12, 0, tzinfo=UTC)


def test_entry_date_must_be_real_date():
    with pytest.raises(ValidationError):
        CreateDiaryRequest(entry_date="2026-02-31", content="x")
    with pytest.raises(ValidationError):
        CreateDiaryRequest(entry_date="2026-13-01", content="x")
    assert CreateDiaryRequest(entry_date="2024-02-29", content="x").entry_date == "2024-02-29"


@pytest.fixture
def env():
    engine = create_engine("sqlite+pysqlite:///:memory:")
    Base.metadata.create_all(engine)
    factory = sessionmaker(bind=engine, expire_on_commit=False)
    session = factory()
    session.add_all(
        [
            User(id="alice", email="a@example.com", nickname="A", password_hash="x"),
            User(id="bob", email="b@example.com", nickname="B", password_hash="x"),
            Couple(id="c1", created_at=T0),
            CoupleMember(user_id="alice", couple_id="c1", joined_at=T0),
            CoupleMember(user_id="bob", couple_id="c1", joined_at=T0),
        ]
    )
    session.commit()
    yield session
    session.close()
    engine.dispose()


def test_diary_list_limit_and_cursor(env):
    session = env
    for i in range(10):
        session.add(
            Diary(
                id=f"d{i}",
                user_id="alice",
                entry_date=f"2026-12-{i + 1:02d}",
                content=f"entry {i}",
                created_at=T0 + timedelta(days=i),
                updated_at=T0,
            )
        )
    session.commit()
    svc = DiaryService(session)
    page1, cursor = svc.list_diaries(user_id="alice", limit=3)
    assert len(page1) == 3
    assert cursor
    page2, _ = svc.list_diaries(user_id="alice", limit=3, cursor=cursor)
    assert len(page2) == 3
    assert {d.id for d in page1}.isdisjoint({d.id for d in page2})


def test_common_memories_limit(env):
    session = env
    for i in range(10):
        session.add(
            Message(
                id=f"m{i}",
                couple_id="c1",
                sender_id="alice",
                content=f"capsule {i}",
                message_type="capsule",
                metadata_json="{}",
                idempotency_key=f"k{i}",
                created_at=T0 + timedelta(hours=i),
            )
        )
    session.commit()
    svc = CommonMemoryService(session, clock=lambda: T0)
    items, cursor = svc.list(user_id="alice", filter_by="all", limit=4)
    assert len(items) == 4
    assert cursor
    items2, _ = svc.list(user_id="alice", filter_by="all", limit=4, cursor=cursor)
    assert {i.id for i in items}.isdisjoint({i.id for i in items2})


def test_indexes_declared_in_models():
    msg_indexes = {tuple(i.columns.keys()) for i in Message.__table__.indexes}
    assert ("couple_id", "created_at", "id") in msg_indexes
    miss_indexes = {tuple(i.columns.keys()) for i in DollMissEvent.__table__.indexes}
    assert any(cols[:2] == ("couple_id", "sender_user_id") for cols in miss_indexes)
    hnsw = [
        i for i in KnowledgeCard.__table__.indexes if i.name == "ix_knowledge_cards_embedding_hnsw"
    ]
    assert hnsw and hnsw[0].dialect_options["postgresql"]["using"] == "hnsw"


def test_sanitize_file_stem():
    assert sanitize_file_stem("../../etc/passwd") == "passwd"
    assert sanitize_file_stem('a/b\\c:d*e?f"g<h>i|j.jpg') == "c-d-e-f-g-h-i-j"
    assert sanitize_file_stem("...hidden") == "attachment"
    assert sanitize_file_stem("我的 照片 (1).png") == "我的-照片-1"
    assert sanitize_file_stem("") == "attachment"
    assert "/" not in sanitize_file_stem("x/y/z")
    assert ".." not in sanitize_file_stem("....//....//evil")
