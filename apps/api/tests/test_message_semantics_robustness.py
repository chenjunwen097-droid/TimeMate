from datetime import UTC, datetime

import pytest
from app import models  # noqa: F401
from app.db import Base
from app.errors import APIError
from app.messages.service import MessageService
from app.models import Couple, CoupleMember, User
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

T0 = datetime(2026, 12, 11, 12, 0, tzinfo=UTC)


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
    yield session, MessageService(session)
    session.close()
    engine.dispose()


def test_delete_for_me_hides_detail_and_summary(env):
    _, svc = env
    msg = svc.send(user_id="alice", content="只对我消失", idempotency_key="key-00001")
    svc.delete_for_me(user_id="bob", message_id=msg.id)
    with pytest.raises(APIError) as exc:
        svc.detail(user_id="bob", message_id=msg.id)
    assert exc.value.status_code == 404
    latest, unread = svc.chat_summary(user_id="bob")
    assert latest is None
    assert unread == 0
    # partner still sees it; deleting again is idempotent
    assert svc.detail(user_id="alice", message_id=msg.id).id == msg.id
    svc.delete_for_me(user_id="bob", message_id=msg.id)


def test_idempotent_replay_after_recall_not_409(env):
    _, svc = env
    msg = svc.send(user_id="alice", content="发错了撤回", idempotency_key="key-00002")
    svc.set_favorite(user_id="bob", message_id=msg.id, favorite=True)
    svc.recall(user_id="alice", message_id=msg.id)
    replay, created = svc.send_result(
        user_id="alice", content="发错了撤回", idempotency_key="key-00002"
    )
    assert replay.id == msg.id
    assert created is False
    assert replay.recalled_at is not None


def test_idempotent_replay_after_edit_not_409(env):
    _, svc = env
    msg = svc.send(user_id="alice", content="原文内容", idempotency_key="key-00003")
    svc.edit(user_id="alice", message_id=msg.id, content="改后内容")
    replay, created = svc.send_result(
        user_id="alice", content="原文内容", idempotency_key="key-00003"
    )
    assert replay.id == msg.id
    assert created is False
