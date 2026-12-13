from datetime import UTC, datetime, timedelta

import pytest
from app import models  # noqa: F401
from app.ai.harness import MaMaiHarness
from app.db import Base
from app.mamai.service import MaMaiService
from app.messages.service import MessageService
from app.models import AssistantEpisode, AssistantMessage, Couple, CoupleMember, Message, User
from app.settings import Settings
from sqlalchemy import create_engine, select
from sqlalchemy.exc import IntegrityError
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
            Message(
                id="msg1",
                couple_id="c1",
                sender_id="bob",
                content="原话秘密内容不要再引用",
                message_type="text",
                metadata_json="{}",
                idempotency_key="k-msg1",
                created_at=T0,
            ),
        ]
    )
    session.commit()
    settings = Settings(ai_enabled=False)
    svc = MaMaiService(session, settings, MaMaiHarness(settings), clock=lambda: T0)
    yield session, svc
    session.close()
    engine.dispose()


def test_only_one_active_episode_per_user(env):
    session, _ = env
    session.add(
        AssistantEpisode(id="e1", user_id="alice", status="active", created_at=T0, updated_at=T0)
    )
    session.commit()
    session.add(
        AssistantEpisode(
            id="e2",
            user_id="alice",
            status="active",
            created_at=T0 + timedelta(seconds=1),
            updated_at=T0,
        )
    )
    with pytest.raises(IntegrityError):
        session.commit()
    session.rollback()


def test_anchor_invalidated_when_original_recalled(env):
    session, svc = env
    topic = svc.start_new_topic(user_id="alice", selected_message_id="msg1")
    assert topic.active_episode.anchor_preview
    MessageService(session).recall(user_id="bob", message_id="msg1")
    history = svc.get_history(user_id="alice")
    assert history.active_episode.anchor_message_id is None
    assert history.active_episode.anchor_preview is None
    prepared = svc.prepare_stream_message(user_id="alice", content="继续聊聊")
    assert prepared.selected_context is None or "原话秘密" not in prepared.selected_context
    assert prepared.has_anchor is False


def test_stream_idempotency_key_no_duplicate_user_or_assistant(env):
    session, svc = env
    first = svc.send_message(user_id="alice", content="你好麦麦", idempotency_key="stream-key-1")
    second = svc.send_message(user_id="alice", content="你好麦麦", idempotency_key="stream-key-1")
    assert first.user_message.id == second.user_message.id
    assert first.assistant_message.id == second.assistant_message.id
    users = session.scalars(select(AssistantMessage).where(AssistantMessage.role == "user")).all()
    assistants = session.scalars(
        select(AssistantMessage).where(AssistantMessage.role == "assistant")
    ).all()
    assert len(users) == 1
    assert len(assistants) == 1
    episode = session.scalar(select(AssistantEpisode))
    assert episode.turn_count == 1
