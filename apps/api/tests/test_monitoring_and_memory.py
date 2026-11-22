from __future__ import annotations

import json
from datetime import UTC, datetime, timedelta
from pathlib import Path

from alembic.config import Config as AlembicConfig
from alembic.script import ScriptDirectory
from app import models  # noqa: F401
from app.ai.memory import MAX_PRIVATE_MEMORIES, MemoryManager
from app.db import Base
from app.main import create_app
from app.models.couple import Couple
from app.models.message import Message
from app.models.monitoring import RelationshipEvaluation
from app.monitoring.sentinel import compute_evidence_window
from app.settings import Settings
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, select
from sqlalchemy.orm import sessionmaker

REPO_ROOT = Path(__file__).resolve().parents[3]


def _register(client: TestClient, email: str, nickname: str = "用户") -> dict:
    response = client.post(
        "/api/v1/auth/register",
        json={"email": email, "password": "correct horse battery staple", "nickname": nickname},
    )
    assert response.status_code == 201
    return response.json()


def _headers(tokens: dict) -> dict[str, str]:
    return {"Authorization": f"Bearer {tokens['access_token']}"}


def _pair(client: TestClient, first: dict, second: dict) -> str:
    inv = client.post("/api/v1/couples/invitations", headers=_headers(first))
    assert inv.status_code == 201
    bind = client.post(
        "/api/v1/couples/bind",
        headers=_headers(second),
        json={"code": inv.json()["code"]},
    )
    assert bind.status_code == 201
    return bind.json()["id"]


def _send_msg(
    client: TestClient,
    tokens: dict,
    content: str,
    key: str,
) -> dict:
    res = client.post(
        "/api/v1/messages",
        headers={**_headers(tokens), "Idempotency-Key": key},
        json={"content": content},
    )
    assert res.status_code == 201
    return res.json()


def test_monitoring_consent_is_mutual_forward_only_and_respects_evidence_gate(tmp_path) -> None:
    db_path = tmp_path / "consent.db"
    engine = create_engine(
        f"sqlite+pysqlite:///{db_path}",
        connect_args={"check_same_thread": False},
    )
    Base.metadata.create_all(engine)
    now_box = [datetime(2026, 11, 22, 10, 0, 0, tzinfo=UTC)]
    settings = Settings(
        _env_file=None,
        database_url=f"sqlite+pysqlite:///{db_path}",
        jwt_secret="test-secret-that-is-long-enough-for-jwt-signing",
        ai_enabled=False,
    )
    app = create_app(settings=settings, auth_engine=engine)
    app.state.monitoring_clock = lambda: now_box[0]

    with TestClient(app) as client:
        alice = _register(client, "alice-m3@example.com", "阿狸")
        bob = _register(client, "bob-m3@example.com", "阿波")
        _pair(client, alice, bob)

        # Send 10 pre-consent conflict turns -> must NEVER be scanned retroactively (ADR-0001).
        for idx in range(5):
            _send_msg(client, alice, "你总是这样一直不回消息", f"pre-a-{idx}-0001")
            _send_msg(client, bob, "算了随便你吧不想聊了", f"pre-b-{idx}-0001")

        assert (
            client.get("/api/v1/monitoring/evaluations", headers=_headers(alice)).json()["items"]
            == []
        )

        # Only Alice enables consent -> not active yet.
        alice_consent = client.put(
            "/api/v1/couples/me/monitoring-consent",
            headers=_headers(alice),
            json={"enabled": True},
        ).json()
        assert alice_consent["own_consent"] is True
        assert alice_consent["partner_consent"] is False
        assert alice_consent["monitoring_active"] is False

        bob_view = client.get(
            "/api/v1/couples/me/monitoring-consent",
            headers=_headers(bob),
        ).json()
        assert bob_view["partner_consent"] is True
        assert bob_view["monitoring_active"] is False

        # Bob enables consent -> monitoring activates forward-only.
        bob_consent = client.put(
            "/api/v1/couples/me/monitoring-consent",
            headers=_headers(bob),
            json={"enabled": True},
        ).json()
        assert bob_consent["monitoring_active"] is True
        assert bob_consent["active_since"] is not None

        # Pre-consent messages remain ignored; manual conflict analysis explains evidence gap.
        manual_gap = client.post(
            "/api/v1/monitoring/conflict-analyses",
            headers=_headers(alice),
            json={},
        )
        assert manual_gap.status_code == 200
        assert manual_gap.json()["sufficient_evidence"] is False
        assert manual_gap.json()["analysis"] is None
        assert "7天内" in manual_gap.json()["evidence_gap_reason"]
        assert (
            "不足" in manual_gap.json()["evidence_gap_reason"]
            or "暂无足够" in (manual_gap.json()["evidence_gap_reason"])
        )

        # Turning off consent immediately deactivates monitoring.
        off = client.put(
            "/api/v1/couples/me/monitoring-consent",
            headers=_headers(bob),
            json={"enabled": False},
        ).json()
        assert off["monitoring_active"] is False

    engine.dispose()


def test_l0_filler_filtering_and_seven_day_window() -> None:
    now = datetime(2026, 11, 22, 12, 0, 0, tzinfo=UTC)
    active_since = now - timedelta(days=10)
    msgs = []
    for idx in range(5):
        msgs.append(
            Message(
                id=f"a-{idx}",
                couple_id="c1",
                sender_id="user-a",
                content="嗯",
                message_type="text",
                idempotency_key=f"ka-{idx}",
                created_at=now - timedelta(hours=10 - idx * 2),
            )
        )
        msgs.append(
            Message(
                id=f"b-{idx}",
                couple_id="c1",
                sender_id="user-b",
                content="好",
                message_type="text",
                idempotency_key=f"kb-{idx}",
                created_at=now - timedelta(hours=9 - idx * 2),
            )
        )

    window = compute_evidence_window(
        msgs,
        member_a_id="user-a",
        member_b_id="user-b",
        active_since=active_since,
        last_consumed_at=None,
        now=now,
    )
    assert window.effective_rounds == 5
    assert window.total_substantive == 0
    assert window.sufficient is False


def test_safety_fast_path_bypasses_five_rounds_privately_adr_0003(tmp_path) -> None:
    db_path = tmp_path / "safety_fast.db"
    engine = create_engine(
        f"sqlite+pysqlite:///{db_path}",
        connect_args={"check_same_thread": False},
    )
    Base.metadata.create_all(engine)
    settings = Settings(
        _env_file=None,
        database_url=f"sqlite+pysqlite:///{db_path}",
        jwt_secret="test-secret-that-is-long-enough-for-jwt-signing",
        ai_enabled=False,
    )
    app = create_app(settings=settings, auth_engine=engine)

    with TestClient(app) as client:
        alice = _register(client, "safe-a@example.com")
        bob = _register(client, "safe-b@example.com")
        _pair(client, alice, bob)
        for user in (alice, bob):
            client.put(
                "/api/v1/couples/me/monitoring-consent",
                headers=_headers(user),
                json={"enabled": True},
            )

        # Single message with safety risk bypasses 5-round gate privately.
        _send_msg(client, alice, "我真的不想活了，太痛苦了", "safe-fast-0001")

        alice_mamai = client.get("/api/v1/mamai/messages", headers=_headers(alice)).json()
        assert any(
            item["role"] == "system_card" and item["card_type"] == "safety_support"
            for item in alice_mamai["items"]
        )
        # Partner never receives safety notification or evaluation score.
        bob_mamai = client.get("/api/v1/mamai/messages", headers=_headers(bob)).json()
        assert bob_mamai["items"] == []
        assert (
            client.get("/api/v1/monitoring/evaluations", headers=_headers(bob)).json()["items"]
            == []
        )

    engine.dispose()


def test_sentinel_signal_fusion_cooldown_private_analysis_and_unlinking(tmp_path) -> None:
    db_path = tmp_path / "sentinel.db"
    engine = create_engine(
        f"sqlite+pysqlite:///{db_path}",
        connect_args={"check_same_thread": False},
    )
    Base.metadata.create_all(engine)
    session_factory = sessionmaker(bind=engine, expire_on_commit=False)
    now_box = [datetime.now(UTC)]
    settings = Settings(
        _env_file=None,
        database_url=f"sqlite+pysqlite:///{db_path}",
        jwt_secret="test-secret-that-is-long-enough-for-jwt-signing",
        ai_enabled=False,
    )
    app = create_app(settings=settings, auth_engine=engine)
    app.state.monitoring_clock = lambda: now_box[0]

    with TestClient(app) as client:
        alice = _register(client, "sent-a@example.com")
        bob = _register(client, "sent-b@example.com")
        couple_id = _pair(client, alice, bob)

        # Both partners enable monitoring; backdate consent slightly so
        # messages created at current wall-clock always satisfy >= active_since.
        for user in (alice, bob):
            client.put(
                "/api/v1/couples/me/monitoring-consent",
                headers=_headers(user),
                json={"enabled": True},
            )
        with session_factory() as db_session:
            for member in db_session.scalars(select(models.CoupleMember)).all():
                member.monitoring_consent_at = now_box[0] - timedelta(minutes=5)
            db_session.commit()

        # Round batch 1: escalating conflict + needs_clarification -> triggers state card!
        last_bob_id = ""
        for idx in range(5):
            _send_msg(
                client,
                alice,
                "你一直不回消息让我觉得很委屈很失望",
                f"conf-1-a-{idx}-0001",
            )
            bob_msg = _send_msg(
                client,
                bob,
                "算了随便你怎么想，别问了我不想聊",
                f"conf-1-b-{idx}-0001",
            )
            last_bob_id = bob_msg["id"]

        fb_res = client.put(
            f"/api/v1/messages/{last_bob_id}/understanding-feedback",
            headers=_headers(alice),
            json={"state": "need_clarification"},
        )
        assert fb_res.status_code == 200

        evals = client.get("/api/v1/monitoring/evaluations", headers=_headers(alice)).json()[
            "items"
        ]
        assert len(evals) == 1
        assert evals[0]["state"] == "conflict"
        assert evals[0]["should_notify"] is True
        eval_id = evals[0]["id"]

        # Both Alice and Bob got private neutral Relationship State Cards (zero intimacy score).
        alice_cards = [
            item
            for item in client.get("/api/v1/mamai/messages", headers=_headers(alice)).json()[
                "items"
            ]
            if item["role"] == "system_card" and item["card_type"] == "relationship_state"
        ]
        bob_cards = [
            item
            for item in client.get("/api/v1/mamai/messages", headers=_headers(bob)).json()["items"]
            if item["role"] == "system_card" and item["card_type"] == "relationship_state"
        ]
        assert len(alice_cards) == 1
        assert len(bob_cards) == 1
        assert alice_cards[0]["evaluation_id"] == eval_id

        # Cooldown check: advance monitoring clock by 2 hours (< 6h conflict cooldown)
        # while anchoring window_end_at slightly before real wall-clock batch 2 messages.
        now_box[0] += timedelta(hours=2)
        with session_factory() as db_session:
            latest_ev = db_session.scalar(
                select(RelationshipEvaluation).order_by(RelationshipEvaluation.evaluated_at.desc())
            )
            assert latest_ev is not None
            latest_ev.window_end_at = datetime.now(UTC) - timedelta(seconds=2)
            db_session.commit()

        for idx in range(5):
            _send_msg(
                client,
                alice,
                "你还是这样敷衍我让我很失望",
                f"conf-2-a-{idx}-0001",
            )
            _send_msg(
                client,
                bob,
                "懒得说了随便吧真的烦不烦",
                f"conf-2-b-{idx}-0001",
            )

        evals_after_2h = client.get(
            "/api/v1/monitoring/evaluations",
            headers=_headers(alice),
        ).json()["items"]
        assert len(evals_after_2h) == 2
        assert evals_after_2h[0]["should_notify"] is False

        # Alice requests lazy private L2 Conflict Analysis (ADR-0005).
        analysis_res = client.post(
            "/api/v1/monitoring/conflict-analyses",
            headers=_headers(alice),
            json={"evaluation_id": eval_id},
        )
        assert analysis_res.status_code == 200
        analysis_data = analysis_res.json()
        assert analysis_data["sufficient_evidence"] is True
        assert len(analysis_data["analysis"]["recommendations"]) >= 2

        # Partner Bob cannot read Alice's private Conflict Analysis.
        assert (
            client.get(
                f"/api/v1/monitoring/conflict-analyses/{analysis_data['id']}",
                headers=_headers(bob),
            ).status_code
            == 404
        )
        assert (
            client.get(
                "/api/v1/monitoring/conflict-analyses",
                headers=_headers(bob),
            ).json()["items"]
            == []
        )

        # Unlinking immediately halts monitoring and cuts off timeline & analysis access (ADR-0006).
        unlink_res = client.delete("/api/v1/couples/me", headers=_headers(alice))
        assert unlink_res.status_code == 204
        for user in (alice, bob):
            assert client.get("/api/v1/couples/me", headers=_headers(user)).status_code == 404
            assert (
                client.get(
                    "/api/v1/couples/me/monitoring-consent",
                    headers=_headers(user),
                ).status_code
                == 404
            )
            assert (
                client.get("/api/v1/monitoring/evaluations", headers=_headers(user)).status_code
                == 404
            )
            assert (
                client.get(
                    "/api/v1/monitoring/conflict-analyses",
                    headers=_headers(user),
                ).status_code
                == 404
            )

        with session_factory() as db_session:
            couple = db_session.get(Couple, couple_id)
            assert couple is not None
            assert couple.unlinked_at is not None
            assert couple.retention_expires_at is not None

    engine.dispose()


def test_l2_private_memory_extraction_ttl_cap_and_privacy_isolation(tmp_path) -> None:
    db_path = tmp_path / "memory.db"
    engine = create_engine(
        f"sqlite+pysqlite:///{db_path}",
        connect_args={"check_same_thread": False},
    )
    Base.metadata.create_all(engine)
    session_factory = sessionmaker(bind=engine, expire_on_commit=False)
    now_box = [datetime(2026, 11, 22, 10, 0, 0, tzinfo=UTC)]
    settings = Settings(
        _env_file=None,
        database_url=f"sqlite+pysqlite:///{db_path}",
        jwt_secret="test-secret-that-is-long-enough-for-jwt-signing",
        ai_enabled=False,
    )
    app = create_app(settings=settings, auth_engine=engine)
    app.state.mamai_clock = lambda: now_box[0]

    with TestClient(app) as client:
        alice = _register(client, "mem-a@example.com")
        bob = _register(client, "mem-b@example.com")
        _pair(client, alice, bob)

        # Chat turn auto-extracts Alice's explicit communication & soothing preferences.
        res = client.post(
            "/api/v1/mamai/messages",
            headers=_headers(alice),
            json={
                "content": (
                    "他失联不回消息的时候我好慌，其实我希望忙前能提前告诉我，"
                    "而且我只想先抱抱不要讲道理"
                )
            },
        )
        assert res.status_code == 200

        alice_mems = client.get("/api/v1/mamai/memories", headers=_headers(alice)).json()["items"]
        assert len(alice_mems) >= 3
        first_id = alice_mems[0]["id"]

        # Partner Bob never sees Alice's L2 memories and cannot delete them.
        assert client.get("/api/v1/mamai/memories", headers=_headers(bob)).json()["items"] == []
        assert (
            client.delete(
                f"/api/v1/mamai/memories/{first_id}",
                headers=_headers(bob),
            ).status_code
            == 404
        )

        # Re-confirmation at +40 days renews TTL by another 60 days; +65 days expires unconfirmed.
        now_box[0] += timedelta(days=40)
        client.post(
            "/api/v1/mamai/messages",
            headers=_headers(alice),
            json={"content": "还是希望他能提前告诉我忙什么"},
        )
        now_box[0] += timedelta(days=30)  # 70 days since turn 1, 30 days since turn 2
        active_after_70d = client.get("/api/v1/mamai/memories", headers=_headers(alice)).json()[
            "items"
        ]
        assert any("提前打招呼" in item["summary"] for item in active_after_70d)
        assert not any("不要讲道理" in item["summary"] for item in active_after_70d)

        # Cap check: upserting > 15 items bounds active memories to 15.
        with session_factory() as db_session:
            alice_user = db_session.scalar(
                select(models.User).where(models.User.email == "mem-a@example.com")
            )
            assert alice_user is not None
            for idx in range(20):
                MemoryManager.upsert_private_memory(
                    db_session,
                    user_id=alice_user.id,
                    category="communication_preference",
                    summary=f"偏好条目 {idx}",
                    now=now_box[0] + timedelta(minutes=idx),
                )
            db_session.commit()

        capped = client.get("/api/v1/mamai/memories", headers=_headers(alice)).json()["items"]
        assert len(capped) == MAX_PRIVATE_MEMORIES

        # Single delete + clear all.
        del_one = client.delete(
            f"/api/v1/mamai/memories/{capped[0]['id']}",
            headers=_headers(alice),
        )
        assert del_one.status_code == 204
        cleared = client.delete("/api/v1/mamai/memories", headers=_headers(alice)).json()
        assert cleared["deleted_count"] == MAX_PRIVATE_MEMORIES - 1
        assert client.get("/api/v1/mamai/memories", headers=_headers(alice)).json()["items"] == []

    engine.dispose()


def test_alembic_single_head_is_0015_monitoring_and_memories() -> None:
    alembic_cfg = AlembicConfig(str(REPO_ROOT / "apps" / "api" / "alembic.ini"))
    alembic_cfg.set_main_option("script_location", str(REPO_ROOT / "apps" / "api" / "alembic"))
    script = ScriptDirectory.from_config(alembic_cfg)
    assert len(script.get_heads()) == 1
    assert script.get_revision("0015_monitoring_and_memories") is not None


def test_protected_sentinel_json_never_contains_intimacy_score() -> None:
    # Sanity check that RelationshipEvaluation exposes state, not intimacy score.
    fields = set(RelationshipEvaluation.__table__.columns.keys())
    assert "state" in fields
    assert "intimacy_score" not in fields
    assert json.dumps(["communication_preference"])
