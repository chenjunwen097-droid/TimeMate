import importlib.util
from datetime import UTC, datetime, timedelta
from pathlib import Path
from types import ModuleType

import pytest
from alembic.migration import MigrationContext
from alembic.operations import Operations
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, text
from sqlalchemy import inspect as sa_inspect
from sqlalchemy.orm import Session, sessionmaker

REPO_ROOT = Path(__file__).resolve().parents[3]
VERSIONS_DIR = REPO_ROOT / "apps" / "api" / "alembic" / "versions"
BASE = "/api/v1/doll-light"
T0 = datetime(2026, 12, 11, 22, 0, tzinfo=UTC)


def register(client: TestClient, email: str) -> dict:
    response = client.post(
        "/api/v1/auth/register",
        json={"email": email, "password": "correct horse battery staple"},
    )
    assert response.status_code == 201
    return response.json()


def headers(tokens: dict) -> dict[str, str]:
    return {"Authorization": f"Bearer {tokens['access_token']}"}


def pair_users(client: TestClient, first: dict, second: dict) -> dict:
    invitation = client.post("/api/v1/couples/invitations", headers=headers(first))
    assert invitation.status_code == 201
    paired = client.post(
        "/api/v1/couples/bind",
        headers=headers(second),
        json={"code": invitation.json()["code"]},
    )
    assert paired.status_code == 201
    return paired.json()


class Clock:
    def __init__(self) -> None:
        self.now = T0

    def __call__(self) -> datetime:
        return self.now

    def advance(self, **kwargs) -> None:
        self.now = self.now + timedelta(**kwargs)


@pytest.fixture
def doll_runtime(
    auth_runtime: tuple[TestClient, sessionmaker[Session]],
) -> tuple[TestClient, dict, dict, Clock]:
    client, _session_factory = auth_runtime
    clock = Clock()
    client.app.state.doll_light_clock = clock
    alice = register(client, "alice@example.com")
    bob = register(client, "bob@example.com")
    pair_users(client, alice, bob)
    return client, alice, bob, clock


def bind(client: TestClient, tokens: dict, bound: bool = True, **extra) -> dict:
    response = client.put(
        f"{BASE}/me/binding",
        headers=headers(tokens),
        json={"bound": bound, **extra},
    )
    assert response.status_code == 200, response.text
    return response.json()


def set_state(client: TestClient, tokens: dict, state: str) -> dict:
    response = client.put(
        f"{BASE}/me/state",
        headers=headers(tokens),
        json={"state": state},
    )
    assert response.status_code == 200, response.text
    return response.json()


def partner_view(client: TestClient, tokens: dict) -> dict:
    response = client.get(f"{BASE}/partner", headers=headers(tokens))
    assert response.status_code == 200, response.text
    return response.json()


def set_dnd(client: TestClient, tokens: dict, enabled: bool) -> dict:
    response = client.put(
        f"{BASE}/me/dnd",
        headers=headers(tokens),
        json={"dnd_enabled": enabled},
    )
    assert response.status_code == 200, response.text
    return response.json()


def send_miss(client: TestClient, tokens: dict) -> dict:
    response = client.post(f"{BASE}/miss", headers=headers(tokens))
    assert response.status_code == 201, response.text
    return response.json()


def pending_miss(client: TestClient, tokens: dict) -> list[dict]:
    response = client.get(f"{BASE}/miss/pending", headers=headers(tokens))
    assert response.status_code == 200, response.text
    return response.json()["items"]


def test_state_round_trip_and_defaults(doll_runtime) -> None:
    client, alice, bob, _clock = doll_runtime

    mine = client.get(f"{BASE}/me", headers=headers(alice))
    assert mine.status_code == 200
    assert mine.json() == {
        "state": None,
        "dnd_enabled": False,
        "brightness_percent": 68,
        "bound": False,
        "bound_at": None,
        "device_label": None,
        "updated_at": None,
        "heartbeat_at": None,
    }

    bind(client, alice, device_label="客厅玩偶")
    updated = set_state(client, alice, "home")
    assert updated["state"] == "home"
    assert updated["bound"] is True
    assert updated["device_label"] == "客厅玩偶"
    assert updated["bound_at"] == "2026-12-11T22:00:00Z"
    assert updated["updated_at"] == "2026-12-11T22:00:00Z"
    assert updated["heartbeat_at"] == "2026-12-11T22:00:00Z"

    partner = partner_view(client, bob)
    assert partner["effective_state"] == "home"
    assert partner["state"] == "home"
    assert partner["bound"] is True
    assert partner["dnd_enabled"] is False
    assert partner["updated_at"] == "2026-12-11T22:00:00Z"


@pytest.mark.parametrize("state", ["miss", "lost", "idle", "dnd"])
def test_non_true_states_are_rejected(doll_runtime, state: str) -> None:
    client, alice, _bob, _clock = doll_runtime
    response = client.put(
        f"{BASE}/me/state",
        headers=headers(alice),
        json={"state": state},
    )
    assert response.status_code == 422


@pytest.mark.parametrize("brightness", [9, 101])
def test_brightness_out_of_range_is_rejected(doll_runtime, brightness: int) -> None:
    client, alice, _bob, _clock = doll_runtime
    response = client.put(
        f"{BASE}/me/brightness",
        headers=headers(alice),
        json={"brightness_percent": brightness},
    )
    assert response.status_code == 422


def test_dnd_and_brightness_before_state_keep_defaults(doll_runtime) -> None:
    client, alice, bob, _clock = doll_runtime
    bind(client, alice)

    dnd = client.put(
        f"{BASE}/me/dnd",
        headers=headers(alice),
        json={"dnd_enabled": True},
    )
    assert dnd.status_code == 200
    assert dnd.json()["dnd_enabled"] is True
    assert dnd.json()["state"] is None
    assert dnd.json()["brightness_percent"] == 68

    for brightness in (10, 100):
        response = client.put(
            f"{BASE}/me/brightness",
            headers=headers(alice),
            json={"brightness_percent": brightness},
        )
        assert response.status_code == 200
        assert response.json()["brightness_percent"] == brightness
        assert response.json()["dnd_enabled"] is True

    # Bound but never set a state -> idle; dnd reported separately.
    partner = partner_view(client, bob)
    assert partner["effective_state"] == "idle"
    assert partner["state"] is None
    assert partner["dnd_enabled"] is True


def test_unbound_partner_is_lost_even_with_fresh_state(doll_runtime) -> None:
    client, alice, bob, _clock = doll_runtime
    set_state(client, alice, "home")

    partner = partner_view(client, bob)
    assert partner["effective_state"] == "lost"
    assert partner["bound"] is False

    bind(client, alice)
    assert partner_view(client, bob)["effective_state"] == "home"

    unbound = bind(client, alice, bound=False)
    assert unbound["bound"] is False
    assert unbound["bound_at"] is None
    assert unbound["device_label"] is None
    assert partner_view(client, bob)["effective_state"] == "lost"


@pytest.mark.parametrize("state", ["home", "out"])
def test_activity_state_freshness_boundary_600s(doll_runtime, state: str) -> None:
    client, alice, bob, clock = doll_runtime
    bind(client, alice)
    set_state(client, alice, state)

    clock.advance(seconds=600)
    assert partner_view(client, bob)["effective_state"] == state

    clock.advance(seconds=1)
    partner = partner_view(client, bob)
    assert partner["effective_state"] == "lost"
    assert partner["state"] is None  # lost hides raw state
    assert partner["heartbeat_at"] is None


def test_heartbeat_extends_freshness_without_touching_updated_at(doll_runtime) -> None:
    client, alice, bob, clock = doll_runtime
    bind(client, alice)
    set_state(client, alice, "home")

    clock.advance(seconds=500)
    heartbeat = client.post(f"{BASE}/me/heartbeat", headers=headers(alice))
    assert heartbeat.status_code == 200
    assert heartbeat.json()["heartbeat_at"] == "2026-12-11T22:08:20Z"
    assert heartbeat.json()["updated_at"] == "2026-12-11T22:00:00Z"

    clock.advance(seconds=600)
    assert partner_view(client, bob)["effective_state"] == "home"
    clock.advance(seconds=1)
    assert partner_view(client, bob)["effective_state"] == "lost"


def test_presleep_freshness_boundary_690s(doll_runtime) -> None:
    client, alice, bob, clock = doll_runtime
    bind(client, alice)
    set_state(client, alice, "presleep")

    clock.advance(seconds=690)
    assert partner_view(client, bob)["effective_state"] == "presleep"
    clock.advance(seconds=1)
    assert partner_view(client, bob)["effective_state"] == "lost"


def test_sleep_freshness_boundary_14h(doll_runtime) -> None:
    client, alice, bob, clock = doll_runtime
    bind(client, alice)
    set_state(client, alice, "sleep")

    clock.advance(hours=14)
    assert partner_view(client, bob)["effective_state"] == "sleep"
    clock.advance(seconds=1)
    assert partner_view(client, bob)["effective_state"] == "lost"


def test_sleep_freshness_uses_newer_of_heartbeat_and_updated(doll_runtime) -> None:
    client, alice, bob, clock = doll_runtime
    bind(client, alice)
    set_state(client, alice, "sleep")

    # A heartbeat 13h in keeps sleep alive past the original 14h mark.
    clock.advance(hours=13)
    heartbeat = client.post(f"{BASE}/me/heartbeat", headers=headers(alice))
    assert heartbeat.status_code == 200
    clock.advance(hours=14)
    assert partner_view(client, bob)["effective_state"] == "sleep"
    clock.advance(seconds=1)
    assert partner_view(client, bob)["effective_state"] == "lost"


def test_dnd_is_overlay_and_does_not_replace_state(doll_runtime) -> None:
    client, alice, bob, _clock = doll_runtime
    bind(client, alice)
    set_state(client, alice, "home")

    client.put(
        f"{BASE}/me/dnd",
        headers=headers(alice),
        json={"dnd_enabled": True},
    )
    partner = partner_view(client, bob)
    assert partner["effective_state"] == "home"
    assert partner["dnd_enabled"] is True

    mine = client.get(f"{BASE}/me", headers=headers(alice)).json()
    assert mine["state"] == "home"
    assert mine["dnd_enabled"] is True


def test_unpaired_user_gets_explicit_error(auth_runtime) -> None:
    client, _session_factory = auth_runtime
    solo = register(client, "solo@example.com")

    calls = [
        ("get", f"{BASE}/me", None),
        ("get", f"{BASE}/partner", None),
        ("put", f"{BASE}/me/state", {"state": "home"}),
        ("post", f"{BASE}/me/heartbeat", None),
        ("put", f"{BASE}/me/dnd", {"dnd_enabled": True}),
        ("put", f"{BASE}/me/brightness", {"brightness_percent": 50}),
        ("put", f"{BASE}/me/binding", {"bound": True}),
        ("post", f"{BASE}/miss", None),
        ("get", f"{BASE}/miss/pending", None),
        ("post", f"{BASE}/miss/some-id/ack", None),
    ]
    for method, path, body in calls:
        response = client.request(method, path, headers=headers(solo), json=body)
        assert response.status_code == 403, (method, path, response.text)
        assert response.json()["error"]["code"] == "not_couple_member"


def test_miss_in_single_member_couple_is_explicit_error(auth_runtime) -> None:
    # 票07: couple 里只有自己（对方成员已不在）时不许假 live 回执。
    from app.models import Couple, CoupleMember

    client, session_factory = auth_runtime
    solo = register(client, "single@example.com")
    with session_factory() as session:
        couple = Couple()
        session.add(couple)
        session.flush()
        session.add(CoupleMember(user_id=solo["user"]["id"], couple_id=couple.id))
        session.commit()

    response = client.post(f"{BASE}/miss", headers=headers(solo))
    assert response.status_code == 409, response.text
    assert response.json()["error"]["code"] == "partner_missing"
    # 不落事件：pending 仍为空。
    assert pending_miss(client, solo) == []


def test_unauthenticated_is_rejected(doll_runtime) -> None:
    client, _alice, _bob, _clock = doll_runtime
    assert client.get(f"{BASE}/me").status_code == 401
    assert client.get(f"{BASE}/partner").status_code == 401
    assert client.post(f"{BASE}/miss").status_code == 401
    assert client.get(f"{BASE}/miss/pending").status_code == 401
    assert client.post(f"{BASE}/miss/some-id/ack").status_code == 401


def test_cannot_write_partner_state(doll_runtime) -> None:
    client, alice, bob, _clock = doll_runtime
    bind(client, bob)
    set_state(client, bob, "out")

    # No partner write route exists.
    response = client.put(
        f"{BASE}/partner/state",
        headers=headers(alice),
        json={"state": "sleep"},
    )
    assert response.status_code in (404, 405)

    # A spoofed user_id in the body only ever writes the caller.
    response = client.put(
        f"{BASE}/me/state",
        headers=headers(alice),
        json={"state": "sleep", "user_id": bob["user"]["id"]},
    )
    assert response.status_code == 200
    assert partner_view(client, alice)["effective_state"] == "out"
    mine = client.get(f"{BASE}/me", headers=headers(alice)).json()
    assert mine["state"] == "sleep"


def _load_migration(filename: str) -> ModuleType:
    spec = importlib.util.spec_from_file_location(filename[:-3], VERSIONS_DIR / filename)
    assert spec is not None and spec.loader is not None
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def test_migration_0021_upgrades_and_downgrades(tmp_path) -> None:
    migration = _load_migration("0021_create_doll_light_tables.py")
    assert migration.revision == "0021_doll_light_tables"
    assert migration.down_revision == "0020_drop_partner_status"

    engine = create_engine(f"sqlite+pysqlite:///{tmp_path / 'migration.db'}")
    with engine.begin() as connection:
        connection.execute(text("CREATE TABLE users (id VARCHAR(36) PRIMARY KEY)"))
        connection.execute(text("CREATE TABLE couples (id VARCHAR(36) PRIMARY KEY)"))
        context = MigrationContext.configure(connection)
        with Operations.context(context):
            migration.upgrade()
        inspector = sa_inspect(connection)
        tables = set(inspector.get_table_names())
        assert {"doll_light_states", "doll_bindings", "doll_miss_events"} <= tables

        state_columns = {c["name"] for c in inspector.get_columns("doll_light_states")}
        assert state_columns == {
            "user_id",
            "state",
            "dnd_enabled",
            "brightness_percent",
            "updated_at",
            "heartbeat_at",
        }
        binding_columns = {c["name"] for c in inspector.get_columns("doll_bindings")}
        assert binding_columns == {"user_id", "bound", "bound_at", "device_label"}
        miss_columns = {c["name"] for c in inspector.get_columns("doll_miss_events")}
        assert miss_columns == {
            "id",
            "sender_user_id",
            "couple_id",
            "status",
            "created_at",
            "acknowledged_at",
        }
        assert {fk["referred_table"] for fk in inspector.get_foreign_keys("doll_light_states")} == {
            "users"
        }
        assert {fk["referred_table"] for fk in inspector.get_foreign_keys("doll_miss_events")} == {
            "users",
            "couples",
        }

        with Operations.context(context):
            migration.downgrade()
        inspector = sa_inspect(connection)
        tables = set(inspector.get_table_names())
        assert not ({"doll_light_states", "doll_bindings", "doll_miss_events"} & tables)


def test_miss_live_receipt_pending_and_ack_flow(doll_runtime) -> None:
    client, alice, bob, clock = doll_runtime

    receipt = send_miss(client, alice)
    assert receipt["status"] == "live"
    assert receipt["sender_user_id"] == alice["user"]["id"]
    assert receipt["created_at"] == "2026-12-11T22:00:00Z"
    assert receipt["acknowledged_at"] is None
    assert receipt["id"]

    # Pending is the receiver's view: the sender never sees their own miss.
    assert pending_miss(client, alice) == []
    pending = pending_miss(client, bob)
    assert [item["id"] for item in pending] == [receipt["id"]]
    assert pending[0]["status"] == "live"

    acked = client.post(f"{BASE}/miss/{receipt['id']}/ack", headers=headers(bob))
    assert acked.status_code == 200, acked.text
    assert acked.json()["id"] == receipt["id"]
    assert acked.json()["acknowledged_at"] == "2026-12-11T22:00:00Z"
    assert pending_miss(client, bob) == []

    # Re-acking is idempotent and keeps the first acknowledgement time.
    clock.advance(hours=1)
    again = client.post(f"{BASE}/miss/{receipt['id']}/ack", headers=headers(bob))
    assert again.status_code == 200
    assert again.json()["acknowledged_at"] == "2026-12-11T22:00:00Z"


def test_miss_is_stored_while_partner_in_dnd(doll_runtime) -> None:
    client, alice, bob, _clock = doll_runtime
    set_dnd(client, bob, True)

    receipt = send_miss(client, alice)
    assert receipt["status"] == "stored"
    pending = pending_miss(client, bob)
    assert [(item["id"], item["status"]) for item in pending] == [(receipt["id"], "stored")]

    set_dnd(client, bob, False)
    assert send_miss(client, alice)["status"] == "live"


def test_miss_does_not_write_state_or_change_effective_state(doll_runtime) -> None:
    client, alice, bob, clock = doll_runtime
    bind(client, bob)
    set_state(client, bob, "home")
    clock.advance(minutes=5)

    send_miss(client, alice)

    partner = partner_view(client, alice)
    assert partner["effective_state"] == "home"
    assert partner["state"] == "home"
    assert partner["updated_at"] == "2026-12-11T22:00:00Z"
    # Neither side gains or touches a state row by sending/receiving a miss.
    mine = client.get(f"{BASE}/me", headers=headers(alice)).json()
    assert mine["state"] is None
    assert mine["updated_at"] is None
    bobs = client.get(f"{BASE}/me", headers=headers(bob)).json()
    assert bobs["updated_at"] == "2026-12-11T22:00:00Z"


def test_miss_expires_after_24h_unacknowledged(doll_runtime) -> None:
    client, alice, bob, clock = doll_runtime
    receipt = send_miss(client, alice)

    clock.advance(hours=24)
    assert [item["id"] for item in pending_miss(client, bob)] == [receipt["id"]]

    clock.advance(seconds=1)
    assert pending_miss(client, bob) == []
    acked = client.post(f"{BASE}/miss/{receipt['id']}/ack", headers=headers(bob))
    assert acked.status_code == 404
    assert acked.json()["error"]["code"] == "miss_event_not_found"


def test_expired_miss_status_is_persisted(auth_runtime) -> None:
    from app.models import DollMissEvent

    client, session_factory = auth_runtime
    clock = Clock()
    client.app.state.doll_light_clock = clock
    alice = register(client, "alice@example.com")
    bob = register(client, "bob@example.com")
    pair_users(client, alice, bob)
    receipt = send_miss(client, alice)

    clock.advance(hours=24, seconds=1)
    assert pending_miss(client, bob) == []

    with session_factory() as session:
        row = session.get(DollMissEvent, receipt["id"])
        assert row is not None
        assert row.status == "expired"
        assert row.acknowledged_at is None


def test_only_receiver_can_ack_a_miss(doll_runtime) -> None:
    client, alice, bob, _clock = doll_runtime
    receipt = send_miss(client, alice)

    own = client.post(f"{BASE}/miss/{receipt['id']}/ack", headers=headers(alice))
    assert own.status_code == 404
    assert own.json()["error"]["code"] == "miss_event_not_found"

    charlie = register(client, "charlie@example.com")
    dave = register(client, "dave@example.com")
    pair_users(client, charlie, dave)
    outsider = client.post(f"{BASE}/miss/{receipt['id']}/ack", headers=headers(charlie))
    assert outsider.status_code == 404
    assert outsider.json()["error"]["code"] == "miss_event_not_found"

    missing = client.post(f"{BASE}/miss/no-such-id/ack", headers=headers(bob))
    assert missing.status_code == 404
    assert missing.json()["error"]["code"] == "miss_event_not_found"

    # Failed attempts leave the event pending for the real receiver.
    assert [item["id"] for item in pending_miss(client, bob)] == [receipt["id"]]
    acked = client.post(f"{BASE}/miss/{receipt['id']}/ack", headers=headers(bob))
    assert acked.status_code == 200


def wait_for_doll_light_event(websocket, attempts: int = 100) -> dict:
    # Broker delivery lags ping/pong round-trips by a few turns under
    # TestClient, and the lag grows over a sequence of events, so allow
    # many pings before declaring the event missing.
    for _attempt in range(attempts):
        websocket.send_text("ping")
        while True:
            event = websocket.receive_json()
            if event["type"] == "doll_light":
                return event
            assert event["type"] == "pong"
            break
    raise AssertionError("Did not receive a doll_light event")


def test_state_and_miss_changes_push_doll_light_events_over_live(doll_runtime) -> None:
    client, alice, bob, _clock = doll_runtime
    bind(client, alice)
    couple = client.get("/api/v1/couples/me", headers=headers(alice))
    assert couple.status_code == 200, couple.text
    live_path = f"/api/v1/messages/live/{couple.json()['id']}"

    with client.websocket_connect(live_path, headers=headers(bob)) as bob_live:
        set_state(client, alice, "home")
        event = wait_for_doll_light_event(bob_live)
        assert event["data"] == {
            "kind": "state",
            "user_id": alice["user"]["id"],
            "state": "home",
            "effective_state": "home",
            "dnd_enabled": False,
            "bound": True,
            "updated_at": "2026-12-11T22:00:00Z",
        }

        set_dnd(client, alice, True)
        event = wait_for_doll_light_event(bob_live)
        assert event["data"]["kind"] == "dnd"
        assert event["data"]["user_id"] == alice["user"]["id"]
        assert event["data"]["dnd_enabled"] is True
        assert event["data"]["state"] == "home"

        receipt = send_miss(client, alice)
        event = wait_for_doll_light_event(bob_live)
        assert event["data"] == {
            "kind": "miss",
            "id": receipt["id"],
            "status": "live",
            "sender_user_id": alice["user"]["id"],
            "created_at": "2026-12-11T22:00:00Z",
        }

        acked = client.post(f"{BASE}/miss/{receipt['id']}/ack", headers=headers(bob))
        assert acked.status_code == 200
        event = wait_for_doll_light_event(bob_live)
        assert event["data"] == {
            "kind": "miss_ack",
            "id": receipt["id"],
            "status": "live",
            "sender_user_id": alice["user"]["id"],
            "acknowledged_by": bob["user"]["id"],
            "acknowledged_at": "2026-12-11T22:00:00Z",
        }

        # A stored miss is still pushed (status distinguishes it) so the
        # receiver can refresh pending without lighting up.
        set_dnd(client, bob, True)
        event = wait_for_doll_light_event(bob_live)
        assert event["data"]["kind"] == "dnd"
        assert event["data"]["user_id"] == bob["user"]["id"]
        stored = send_miss(client, alice)
        assert stored["status"] == "stored"
        event = wait_for_doll_light_event(bob_live)
        assert event["data"]["kind"] == "miss"
        assert event["data"]["status"] == "stored"
        assert event["data"]["id"] == stored["id"]

        bind(client, alice, bound=False)
        event = wait_for_doll_light_event(bob_live)
        assert event["data"]["kind"] == "binding"
        assert event["data"]["bound"] is False
        assert event["data"]["effective_state"] == "lost"
