import logging
from datetime import UTC, datetime, timedelta
from types import SimpleNamespace

import pytest
from app import models  # noqa: F401
from app.db import Base
from app.messages.router import _run_monitoring_hook
from app.messages.service import MessageService
from app.models import Couple, CoupleMember, Message, RelationshipEvaluation, User
from app.monitoring import service as monitoring_service
from app.monitoring.service import MonitoringService
from sqlalchemy import create_engine, select
from sqlalchemy.orm import sessionmaker

T0 = datetime(2026, 12, 1, 12, 0, tzinfo=UTC)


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
            Couple(id="couple1", created_at=T0 - timedelta(days=60)),
            CoupleMember(
                user_id="alice", couple_id="couple1", joined_at=T0, monitoring_consent_at=T0
            ),
            CoupleMember(
                user_id="bob", couple_id="couple1", joined_at=T0, monitoring_consent_at=T0
            ),
        ]
    )
    session.commit()
    harness = SimpleNamespace(router=SimpleNamespace(has_live_provider=False))
    yield session, factory, harness
    session.close()
    engine.dispose()


def add_msg(session, mid, sender, when, content="我们好好聊聊今天的事情吧"):
    session.add(
        Message(
            id=mid,
            couple_id="couple1",
            sender_id=sender,
            content=content,
            message_type="text",
            metadata_json="{}",
            idempotency_key=f"key-{mid}",
            created_at=when,
        )
    )
    session.commit()


def test_window_query_is_incremental_not_full_history(env, monkeypatch):
    session, _, harness = env
    # 30 old messages inside consent but outside 7d evidence window
    for i in range(30):
        add_msg(session, f"old{i}", "alice" if i % 2 else "bob", T0 + timedelta(hours=i))
    now = T0 + timedelta(days=30)
    for i in range(4):
        add_msg(session, f"new{i}", "alice" if i % 2 else "bob", now - timedelta(hours=4 - i))
    captured = {}
    real = monitoring_service.compute_evidence_window

    def spy(messages, **kwargs):
        captured["ids"] = [m.id for m in messages]
        return real(messages, **kwargs)

    monkeypatch.setattr(monitoring_service, "compute_evidence_window", spy)
    svc = MonitoringService(session, harness, clock=lambda: now)
    svc.on_authorized_message_saved("new3")
    assert captured["ids"] == ["new0", "new1", "new2", "new3"]


def test_duplicate_evaluation_does_not_republish(env):
    session, _, harness = env
    now = T0 + timedelta(days=1)
    # 12 alternating substantive tension messages -> sufficient + notify
    for i in range(12):
        add_msg(
            session,
            f"m{i}",
            "alice" if i % 2 else "bob",
            now - timedelta(hours=12 - i),
            content="你总是这样，根本不在乎我，每次都冷处理，我真的受够了",
        )
    published = []
    broker = SimpleNamespace(publish=lambda cid, ev: published.append(ev))
    svc = MonitoringService(session, harness, clock=lambda: now)
    first = svc.on_authorized_message_saved("m11", broker=broker)
    second = svc.on_authorized_message_saved("m11", broker=broker)
    evals = session.scalars(select(RelationshipEvaluation)).all()
    assert first is not None
    assert second is None
    assert len(evals) == 1
    assert len(published) <= 1


def test_monitoring_hook_logs_exception(env, caplog):
    _, factory, harness = env

    def boom(*args, **kwargs):
        raise RuntimeError("sentinel exploded")

    harness2 = harness
    orig = MonitoringService.on_authorized_message_saved
    MonitoringService.on_authorized_message_saved = boom
    try:
        with caplog.at_level(logging.ERROR):
            _run_monitoring_hook(factory, harness2, SimpleNamespace(), None, "m1")
    finally:
        MonitoringService.on_authorized_message_saved = orig
    assert "monitoring" in caplog.text.lower()


def test_idempotent_replay_flag(env):
    session, _, _ = env
    svc = MessageService(session)
    msg, created = svc.send_result(
        user_id="alice", content="hi there friend", idempotency_key="idem-12345"
    )
    again, created_again = svc.send_result(
        user_id="alice", content="hi there friend", idempotency_key="idem-12345"
    )
    assert created is True
    assert created_again is False
    assert msg.id == again.id
