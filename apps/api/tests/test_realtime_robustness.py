import asyncio
import logging
from datetime import UTC, datetime, timedelta

from app import models  # noqa: F401
from app.db import Base
from app.messages.router import _forward_events
from app.models import Couple, CoupleMember, User
from app.realtime.auth import websocket_still_authorized
from app.realtime.broker import CoupleEventBroker
from app.room.router import _forward_room_events
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker


def test_broker_assigns_seq_and_replays_since():
    async def run():
        broker = CoupleEventBroker()
        broker.publish("c1", {"type": "a", "data": {}})
        broker.publish("c1", {"type": "b", "data": {}})
        token, queue = broker.subscribe("c1", asyncio.get_running_loop(), since_seq=1)
        replayed = await asyncio.wait_for(queue.get(), 1)
        assert replayed["type"] == "b"
        assert replayed["seq"] == 2
        broker.publish("c1", {"type": "c", "data": {}})
        live = await asyncio.wait_for(queue.get(), 1)
        assert live["seq"] == 3
        broker.unsubscribe("c1", token)

    asyncio.run(run())


def test_broker_queue_full_logs(caplog):
    async def run():
        broker = CoupleEventBroker(queue_size=1)
        token, queue = broker.subscribe("c1", asyncio.get_running_loop())
        with caplog.at_level(logging.WARNING):
            broker.publish("c1", {"type": "a", "data": {}})
            broker.publish("c1", {"type": "b", "data": {}})
            await asyncio.sleep(0.05)
        broker.unsubscribe("c1", token)
        return queue

    asyncio.run(run())
    assert "queue full" in caplog.text.lower()


class FakeWS:
    def __init__(self):
        self.sent = []

    async def send_json(self, payload):
        self.sent.append(payload)


def test_room_copresence_filtered_by_receiver_preference():
    async def run():
        queue = asyncio.Queue()
        await queue.put({"type": "room.copresence", "data": {"partner_in_room": True}})
        await queue.put({"type": "room.lamp_resonance", "data": {}})
        ws = FakeWS()
        task = asyncio.create_task(
            _forward_room_events(ws, queue, copresence_enabled=lambda: False)
        )
        await asyncio.sleep(0.05)
        task.cancel()
        assert [e["type"] for e in ws.sent] == ["room.lamp_resonance"]

    asyncio.run(run())


def test_relationship_event_filtered_without_consent():
    async def run():
        queue = asyncio.Queue()
        await queue.put({"type": "relationship.state_card", "data": {}})
        await queue.put({"type": "message.new", "data": {}})
        ws = FakeWS()
        task = asyncio.create_task(
            _forward_events(
                ws, queue, authorize_event=lambda ev: ev["type"] != "relationship.state_card"
            )
        )
        await asyncio.sleep(0.05)
        task.cancel()
        assert [e["type"] for e in ws.sent] == ["message.new"]

    asyncio.run(run())


def test_websocket_recheck_token_expiry_and_unlink():
    engine = create_engine("sqlite+pysqlite:///:memory:")
    Base.metadata.create_all(engine)
    factory = sessionmaker(bind=engine, expire_on_commit=False)
    now = datetime(2026, 12, 11, tzinfo=UTC)
    with factory() as s:
        s.add_all(
            [
                User(id="alice", email="a@example.com", nickname="A", password_hash="x"),
                Couple(id="c1", created_at=now),
                CoupleMember(user_id="alice", couple_id="c1", joined_at=now),
            ]
        )
        s.commit()
    exp = int((now + timedelta(hours=1)).timestamp())
    assert websocket_still_authorized(
        factory, user_id="alice", couple_id="c1", token_exp=exp, now=now
    )
    assert not websocket_still_authorized(
        factory,
        user_id="alice",
        couple_id="c1",
        token_exp=int((now - timedelta(seconds=1)).timestamp()),
        now=now,
    )
    with factory() as s:
        couple = s.get(Couple, "c1")
        couple.unlinked_at = now
        s.commit()
    assert not websocket_still_authorized(
        factory, user_id="alice", couple_id="c1", token_exp=exp, now=now
    )
    engine.dispose()
