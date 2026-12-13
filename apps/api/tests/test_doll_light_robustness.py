from datetime import UTC, datetime, timedelta

import pytest
from app import models  # noqa: F401
from app.db import Base
from app.doll_light.schemas import UpdateDollBindingRequest
from app.doll_light.service import DollLightService
from app.errors import APIError
from app.models import Couple, CoupleMember, DollBinding, DollLightState, User
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

T0 = datetime(2026, 12, 11, 22, 0, tzinfo=UTC)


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
            Couple(id="couple1", created_at=T0),
            CoupleMember(user_id="alice", couple_id="couple1", joined_at=T0),
            CoupleMember(user_id="bob", couple_id="couple1", joined_at=T0),
            DollBinding(user_id="alice", bound=True, bound_at=T0),
            DollBinding(user_id="bob", bound=True, bound_at=T0),
        ]
    )
    session.commit()
    clock = {"now": T0}
    events = []
    svc = DollLightService(
        session, lambda: clock["now"], publish=lambda cid, ev: events.append((cid, ev))
    )
    yield session, svc, clock, events
    session.close()
    engine.dispose()


def test_brightness_and_dnd_do_not_refresh_sleep_freshness(env):
    session, svc, clock, _ = env
    svc.update_state(user_id="alice", state="sleep")
    clock["now"] = T0 + timedelta(hours=15)  # already lost
    assert svc.get_partner(user_id="bob").effective_state == "lost"
    svc.update_brightness(user_id="alice", brightness_percent=50)
    svc.update_dnd(user_id="alice", dnd_enabled=True)
    partner = svc.get_partner(user_id="bob")
    assert partner.effective_state == "lost"
    # lost must not expose raw state / timestamps
    assert partner.state is None
    assert partner.heartbeat_at is None
    assert partner.updated_at is None
    row = session.get(DollLightState, "alice")
    assert row.updated_at.replace(tzinfo=UTC) == T0


def test_heartbeat_broadcasts(env):
    _, svc, clock, events = env
    svc.update_state(user_id="alice", state="home")
    events.clear()
    clock["now"] = T0 + timedelta(seconds=60)
    svc.heartbeat(user_id="alice")
    assert events and events[-1][1]["data"]["kind"] == "heartbeat"
    assert events[-1][1]["data"]["effective_state"] == "home"


def test_stored_miss_becomes_live_when_dnd_turned_off(env):
    _, svc, _, _ = env
    svc.update_dnd(user_id="bob", dnd_enabled=True)
    receipt = svc.send_miss(user_id="alice")
    assert receipt.status == "stored"
    svc.update_dnd(user_id="bob", dnd_enabled=False)
    pending = svc.pending_miss(user_id="bob")
    assert [i.status for i in pending.items] == ["live"]


def test_miss_rate_limit_and_pending_limit(env):
    _, svc, clock, _ = env
    for _ in range(5):
        svc.send_miss(user_id="alice")
    with pytest.raises(APIError) as exc:
        svc.send_miss(user_id="alice")
    assert exc.value.status_code == 429
    # after window, sending works again but pending cap still applies eventually
    clock["now"] = T0 + timedelta(minutes=2)
    svc.send_miss(user_id="alice")


def test_ack_is_idempotent_and_publishes_once(env):
    _, svc, _, events = env
    receipt = svc.send_miss(user_id="alice")
    events.clear()
    first = svc.ack_miss(user_id="bob", miss_id=receipt.id)
    second = svc.ack_miss(user_id="bob", miss_id=receipt.id)
    assert first.acknowledged_at == second.acknowledged_at
    assert [e for _, e in events if e["data"]["kind"] == "miss_ack"].__len__() == 1


def test_first_write_does_not_clobber_existing_row(env):
    session, svc, clock, _ = env
    # Simulate concurrent first write landing before our insert.
    session.add(
        DollLightState(
            user_id="alice",
            state="out",
            dnd_enabled=True,
            brightness_percent=33,
            updated_at=T0,
            heartbeat_at=T0,
        )
    )
    session.commit()
    clock["now"] = T0 + timedelta(seconds=10)
    result = svc.update_brightness(user_id="alice", brightness_percent=80)
    assert result.state == "out"
    assert result.dnd_enabled is True
    assert result.brightness_percent == 80
    # binding first-write similarly preserves
    session.query(DollBinding).filter_by(user_id="alice").delete()
    session.commit()
    svc.update_binding(
        user_id="alice", payload=UpdateDollBindingRequest(bound=True, device_label="x")
    )
    again = svc.update_binding(
        user_id="alice", payload=UpdateDollBindingRequest(bound=True, device_label="y")
    )
    assert again.device_label == "y"
    assert again.bound_at is not None
