import json
from datetime import UTC, datetime, timedelta

from app import models  # noqa: F401
from app.ai.harness import MaMaiHarness
from app.ai.providers import AIProviderRouter
from app.db import Base
from app.main import create_app
from app.settings import Settings
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import Session, sessionmaker


def _register(client: TestClient, email: str, nickname: str = "用户") -> dict:
    response = client.post(
        "/api/v1/auth/register",
        json={"email": email, "password": "correct horse battery staple", "nickname": nickname},
    )
    assert response.status_code == 201
    return response.json()


def _headers(tokens: dict) -> dict[str, str]:
    return {"Authorization": f"Bearer {tokens['access_token']}"}


def _pair(client: TestClient, first: dict, second: dict) -> None:
    inv = client.post("/api/v1/couples/invitations", headers=_headers(first))
    assert inv.status_code == 201
    bind = client.post(
        "/api/v1/couples/bind",
        headers=_headers(second),
        json={"code": inv.json()["code"]},
    )
    assert bind.status_code == 201


def test_mamai_chat_persists_episodes_new_topic_divider_and_privacy(
    auth_runtime: tuple[TestClient, sessionmaker[Session]],
) -> None:
    client, _ = auth_runtime
    alice = _register(client, "alice@example.com", "阿狸")
    bob = _register(client, "bob@example.com", "阿波")
    _pair(client, alice, bob)

    partner_msg = client.post(
        "/api/v1/messages",
        headers={**_headers(bob), "Idempotency-Key": "partner-msg-0001"},
        json={"content": "今晚临时要加一会儿班，可能晚点才能聊。"},
    )
    assert partner_msg.status_code == 201
    msg_id = partner_msg.json()["id"]

    # Send first private MaMai message anchored to partner message
    first = client.post(
        "/api/v1/mamai/messages",
        headers=_headers(alice),
        json={"content": "有点失落，不知道怎么回才不显得咄咄逼人", "selected_message_id": msg_id},
    )
    assert first.status_code == 200
    payload = first.json()
    assert payload["active_episode"]["anchor_message_id"] == msg_id
    assert payload["active_episode"]["turn_count"] == 1
    assert payload["assistant_message"]["suggested_draft"]

    # Start a new topic: keeps prior history, inserts divider, opens fresh active episode
    topic = client.post("/api/v1/mamai/episodes/new", headers=_headers(alice), json={})
    assert topic.status_code == 200
    topic_data = topic.json()
    assert topic_data["divider_message"]["role"] == "divider"
    assert topic_data["active_episode"]["id"] != payload["active_episode"]["id"]
    assert topic_data["active_episode"]["turn_count"] == 0

    alice_history = client.get("/api/v1/mamai/messages", headers=_headers(alice))
    assert alice_history.status_code == 200
    roles = [item["role"] for item in alice_history.json()["items"]]
    assert roles == ["user", "assistant", "divider"]

    # Privacy isolation: Bob sees zero of Alice's MaMai history
    bob_history = client.get("/api/v1/mamai/messages", headers=_headers(bob))
    assert bob_history.status_code == 200
    assert bob_history.json()["items"] == []


def test_mamai_streaming_endpoint_emits_sse_and_persists_messages(tmp_path) -> None:
    db_path = tmp_path / "stream.db"
    engine = create_engine(
        f"sqlite+pysqlite:///{db_path}",
        connect_args={"check_same_thread": False},
    )
    Base.metadata.create_all(engine)
    settings = Settings(
        _env_file=None,
        database_url=f"sqlite+pysqlite:///{db_path}",
        jwt_secret="test-secret-that-is-long-enough-for-jwt-signing",
        ai_enabled=True,
        deepseek_api_key="ds-stream-key",
    )

    def fake_stream(_request, _timeout: float):
        chunks = [
            "<think>thinking</think>",
            "我听见你很累了。",
            "你可以试着说：「今晚先好好休息。」",
        ]
        for part in chunks:
            line = "data: " + json.dumps({"choices": [{"delta": {"content": part}}]}) + "\n"
            yield line.encode("utf-8")
        yield b"data: [DONE]\n"

    app = create_app(settings=settings, auth_engine=engine)
    router = AIProviderRouter(settings, stream_transport=fake_stream)
    app.state.ai_harness = MaMaiHarness(settings, router=router)

    with TestClient(app) as client:
        alice = _register(client, "stream@example.com")
        with client.stream(
            "POST",
            "/api/v1/mamai/messages/stream",
            headers=_headers(alice),
            json={"content": "不知道怎么跟他说我今天特别累"},
        ) as resp:
            assert resp.status_code == 200
            body = "".join(resp.iter_text())

        assert "event: meta" in body
        assert "event: delta" in body
        assert "event: done" in body
        assert "<think>" not in body
        assert "我听见你很累了。" in body

        history = client.get("/api/v1/mamai/messages", headers=_headers(alice)).json()
        assert [item["role"] for item in history["items"]] == ["user", "assistant"]
        assert "我听见你很累了。" in history["items"][1]["content"]
        assert history["items"][1]["suggested_draft"] == "今晚先好好休息。"

    engine.dispose()


def test_episode_rotates_automatically_after_six_hours_or_new_anchor(tmp_path) -> None:
    db_path = tmp_path / "clock.db"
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
    now_box = [datetime(2026, 11, 22, 10, 0, 0, tzinfo=UTC)]
    app = create_app(settings=settings, auth_engine=engine)
    app.state.mamai_clock = lambda: now_box[0]

    with TestClient(app) as client:
        alice = _register(client, "clock-a@example.com")
        bob = _register(client, "clock-b@example.com")
        _pair(client, alice, bob)

        m1 = client.post(
            "/api/v1/messages",
            headers={**_headers(bob), "Idempotency-Key": "anchor-1-0001"},
            json={"content": "消息一"},
        ).json()["id"]
        m2 = client.post(
            "/api/v1/messages",
            headers={**_headers(bob), "Idempotency-Key": "anchor-2-0001"},
            json={"content": "消息二"},
        ).json()["id"]

        r1 = client.post(
            "/api/v1/mamai/messages",
            headers=_headers(alice),
            json={"content": "聊聊第一条", "selected_message_id": m1},
        ).json()
        ep1 = r1["active_episode"]["id"]

        # Switching selected_message_id rotates to a new episode
        now_box[0] += timedelta(minutes=5)
        r2 = client.post(
            "/api/v1/mamai/messages",
            headers=_headers(alice),
            json={"content": "再聊聊第二条", "selected_message_id": m2},
        ).json()
        ep2 = r2["active_episode"]["id"]
        assert ep2 != ep1

        # Jumping >6 hours rotates again automatically
        now_box[0] += timedelta(hours=7)
        r3 = client.post(
            "/api/v1/mamai/messages",
            headers=_headers(alice),
            json={"content": "七小时后继续聊", "selected_message_id": m2},
        ).json()
        ep3 = r3["active_episode"]["id"]
        assert ep3 != ep2

        # Cannot anchor a message from an unrelated user/couple
        stranger = _register(client, "stranger@example.com")
        forbidden = client.post(
            "/api/v1/mamai/messages",
            headers=_headers(stranger),
            json={"content": "越权测试", "selected_message_id": m1},
        )
        assert forbidden.status_code == 404

    engine.dispose()


def test_safety_vs_private_vent_boundary_adr_0003_and_0015(
    auth_runtime: tuple[TestClient, sessionmaker[Session]],
) -> None:
    client, _ = auth_runtime
    alice = _register(client, "safety@example.com")

    # Private Vent stays ordinary reflection (ADR-0015)
    vent = client.post(
        "/api/v1/private-vents",
        headers=_headers(alice),
        json={"text": "我今天觉得好累，甚至有一瞬间不想活了"},
    )
    assert vent.status_code == 201
    assert "analysis" in vent.json()
    assert "drafts" in vent.json()

    # MaMai Assistant Conversation triggers deterministic safety-support (ADR-0003)
    chat = client.post(
        "/api/v1/mamai/messages",
        headers=_headers(alice),
        json={"content": "我今天真的不想活了"},
    )
    assert chat.status_code == 200
    assert chat.json()["assistant_message"]["safety_triggered"] is True
    assert chat.json()["assistant_message"]["skill_used"] == "safety-support"
    assert "12320" in chat.json()["assistant_message"]["content"]


def test_active_episode_compacts_summary_beyond_window_without_deleting_history(
    auth_runtime: tuple[TestClient, sessionmaker[Session]],
) -> None:
    client, _ = auth_runtime
    alice = _register(client, "compact@example.com")

    latest = None
    for idx in range(7):
        resp = client.post(
            "/api/v1/mamai/messages",
            headers=_headers(alice),
            json={"content": f"第 {idx + 1} 轮倾诉：今天有点想他了"},
        )
        assert resp.status_code == 200
        latest = resp.json()

    assert latest is not None
    assert latest["active_episode"]["turn_count"] == 7
    assert latest["active_episode"]["summary"]

    history = client.get("/api/v1/mamai/messages", headers=_headers(alice)).json()
    assert len(history["items"]) == 14


def test_mamai_voice_anchor_keeps_duration_preview_and_feeds_silent_transcript(
    auth_runtime: tuple[TestClient, sessionmaker[Session]],
) -> None:
    from app.providers.speech_to_text import TranscriptResult

    client, session_factory = auth_runtime

    expected_key: list[str] = []

    class FakeAudioStorage:
        def download(self, object_key: str) -> bytes:
            assert object_key == expected_key[0]
            return b"voice-anchor-bytes"

    class FakeSpeechProvider:
        def transcribe(self, audio: bytes, content_type: str) -> TranscriptResult:
            assert audio == b"voice-anchor-bytes"
            return TranscriptResult(text="刚才语气太急了，其实只是怕你不开心")

    client.app.state.private_audio_storage = FakeAudioStorage()
    client.app.state.speech_to_text_provider = FakeSpeechProvider()

    alice = _register(client, "voice-alice@example.com", "阿梨")
    bob = _register(client, "voice-bob@example.com", "小柏")
    _pair(client, alice, bob)
    couple_id = client.get("/api/v1/couples/me", headers=_headers(alice)).json()["id"]
    expected_key.append(f"shared-media/{couple_id}/voice-anchor.m4a")

    voice_msg = client.post(
        "/api/v1/messages",
        headers={**_headers(bob), "Idempotency-Key": "voice-anchor-0001"},
        json={
            "message_type": "voice",
            "metadata": {
                "object_key": expected_key[0],
                "content_type": "audio/m4a",
                "duration_ms": 6200,
            },
        },
    ).json()

    resp = client.post(
        "/api/v1/mamai/messages",
        headers=_headers(alice),
        json={
            "content": "TA 这句语音让我有点不知所措，帮我想想怎么回",
            "selected_message_id": voice_msg["id"],
        },
    )
    assert resp.status_code == 200
    payload = resp.json()
    assert payload["active_episode"]["anchor_preview"] == "语音 6″"
    assert "刚才语气太急了" not in payload["active_episode"]["anchor_preview"]

    from app.mamai.service import MaMaiService

    with session_factory() as db:
        svc = MaMaiService(
            db,
            client.app.state.settings,
            client.app.state.ai_harness,
            audio_storage=client.app.state.private_audio_storage,
            speech_provider=client.app.state.speech_to_text_provider,
        )
        ep = svc._latest_active_episode(user_id=alice["user"]["id"])
        assert ep is not None
        selected_ctx = svc._episode_selected_context(ep)
        assert selected_ctx is not None
        assert "语音 6″" in selected_ctx
        assert "刚才语气太急了，其实只是怕你不开心" in selected_ctx


def test_mamai_bilateral_translate_returns_gentle_and_empathy_drafts(
    auth_runtime: tuple[TestClient, sessionmaker[Session]],
) -> None:
    client, _ = auth_runtime
    alice = _register(client, "bi-alice@example.com", "阿梨")

    resp = client.post(
        "/api/v1/mamai/bilateral-translate",
        headers=_headers(alice),
        json={"content": "你每次都是这样，根本不在乎我的感受"},
    )
    assert resp.status_code == 200
    payload = resp.json()
    assert payload["original"] == "你每次都是这样，根本不在乎我的感受"
    assert payload["emotion_detected"]
    assert payload["gentle_draft"]
    assert payload["empathy_draft"]
    assert payload["gentle_draft"] != payload["original"]

    bad_resp = client.post(
        "/api/v1/mamai/bilateral-translate",
        headers=_headers(alice),
        json={"content": "   "},
    )
    assert bad_resp.status_code == 422


def test_mamai_four_stage_rich_blocks_and_history_restoration(
    auth_runtime: tuple[TestClient, sessionmaker[Session]],
) -> None:
    client, _ = auth_runtime
    alice = _register(client, "blocks-alice@example.com", "阿梨")

    stage1_resp = client.post(
        "/api/v1/mamai/messages",
        headers=_headers(alice),
        json={"content": "今天心里堵堵的，也不知道为什么突然这么委屈"},
    )
    assert stage1_resp.status_code == 200
    stage1_msg = stage1_resp.json()["assistant_message"]
    assert stage1_msg["questions"]
    assert len(stage1_msg["questions"]) >= 1

    history = client.get("/api/v1/mamai/messages", headers=_headers(alice)).json()
    assistant_items = [item for item in history["items"] if item["role"] == "assistant"]
    assert assistant_items
    assert assistant_items[-1]["questions"] == stage1_msg["questions"]

    stage0_resp = client.post(
        "/api/v1/mamai/messages",
        headers=_headers(alice),
        json={"content": "TA 说今晚有点累先睡了，请帮我想两句温柔一点的回复"},
    )
    assert stage0_resp.status_code == 200
    stage0_msg = stage0_resp.json()["assistant_message"]
    assert stage0_msg["table"] is not None
    assert stage0_msg["draft_cards"] and len(stage0_msg["draft_cards"]) >= 2


def test_bilateral_translate_injects_recent_couple_context_and_isolates_private_data(
    tmp_path,
) -> None:
    db_path = tmp_path / "bilateral_ctx.db"
    engine = create_engine(
        f"sqlite+pysqlite:///{db_path}",
        connect_args={"check_same_thread": False},
    )
    Base.metadata.create_all(engine)
    settings = Settings(
        _env_file=None,
        database_url=f"sqlite+pysqlite:///{db_path}",
        jwt_secret="test-secret-that-is-long-enough-for-jwt-signing",
        ai_enabled=True,
        deepseek_api_key="ds-ctx-key",
    )

    captured_messages: list[list[dict]] = []

    def fake_transport(request, _timeout: float) -> bytes:
        body = json.loads((request.data or b"{}").decode("utf-8"))
        captured_messages.append(body["messages"])
        return json.dumps(
            {
                "choices": [
                    {
                        "message": {
                            "content": json.dumps(
                                {
                                    "valence": "warm_or_neutral",
                                    "emotion_detected": "表达着想念和想靠近伴侣的心意。",
                                    "gentle_draft": "突然特别想你，好想现在就能抱抱你。",
                                    "empathy_draft": "这会儿满脑子都是你，忙完了多聊会儿呀。",
                                }
                            )
                        }
                    }
                ]
            }
        ).encode("utf-8")

    app = create_app(settings=settings, auth_engine=engine)
    router = AIProviderRouter(settings, transport=fake_transport)
    app.state.ai_harness = MaMaiHarness(settings, router=router)

    with TestClient(app) as client:
        alice = _register(client, "bi-a@example.com", "阿梨")
        bob = _register(client, "bi-b@example.com", "阿波")
        _pair(client, alice, bob)

        # Couple conversation messages
        client.post(
            "/api/v1/messages",
            headers={**_headers(bob), "Idempotency-Key": "bi-msg-1"},
            json={"content": "抱抱老公"},
        )
        client.post(
            "/api/v1/messages",
            headers={**_headers(alice), "Idempotency-Key": "bi-msg-2"},
            json={"content": "抱抱啦"},
        )
        recalled = client.post(
            "/api/v1/messages",
            headers={**_headers(bob), "Idempotency-Key": "bi-msg-recalled"},
            json={"content": "这条撤回的消息不该出现"},
        ).json()
        recall_resp = client.delete(
            f"/api/v1/messages/{recalled['id']}",
            headers=_headers(bob),
        )
        assert recall_resp.status_code == 204

        # Bob's private data must NEVER leak into Alice's bilateral translation prompt
        client.post(
            "/api/v1/private-vents",
            headers=_headers(bob),
            json={"text": "BOB_PRIVATE_VENT_SECRET_999"},
        )

        resp = client.post(
            "/api/v1/mamai/bilateral-translate",
            headers=_headers(alice),
            json={"content": "我想你啦"},
        )
        assert resp.status_code == 200
        payload = resp.json()
        assert payload["valence"] == "warm_or_neutral"
        assert payload["can_send_original_directly"] is True
        assert payload["gentle_label"] == "推荐版本一 · 更细腻温暖"

    assert captured_messages
    joined = "\n".join(str(m["content"]) for m in captured_messages[0])
    assert "伴侣：抱抱老公" in joined
    assert "我：抱抱啦" in joined
    assert '<draft_to_rewrite speaker="我" target="伴侣">' in joined
    assert "这条撤回的消息不该出现" not in joined
    assert "BOB_PRIVATE_VENT_SECRET_999" not in joined
    engine.dispose()


def test_mamai_chat_preserves_anchor_sender_role_for_self_and_partner_messages(
    tmp_path,
) -> None:
    db_path = tmp_path / "anchor_speaker.db"
    engine = create_engine(
        f"sqlite+pysqlite:///{db_path}",
        connect_args={"check_same_thread": False},
    )
    Base.metadata.create_all(engine)
    settings = Settings(
        _env_file=None,
        database_url=f"sqlite+pysqlite:///{db_path}",
        jwt_secret="test-secret-that-is-long-enough-for-jwt-signing",
        ai_enabled=True,
        deepseek_api_key="ds-anchor-key",
    )

    captured_prompts: list[list[dict]] = []

    def fake_transport(request, _timeout: float) -> bytes:
        body = json.loads((request.data or b"{}").decode("utf-8"))
        captured_prompts.append(body["messages"])
        return json.dumps(
            {
                "choices": [
                    {"message": {"content": "我听到你的顾虑了，我们一起看看这句话怎么表达更稳妥。"}}
                ]
            }
        ).encode("utf-8")

    app = create_app(settings=settings, auth_engine=engine)
    router = AIProviderRouter(settings, transport=fake_transport)
    app.state.ai_harness = MaMaiHarness(settings, router=router)

    with TestClient(app) as client:
        alice = _register(client, "sp-a@example.com", "阿梨")
        bob = _register(client, "sp-b@example.com", "阿波")
        _pair(client, alice, bob)

        self_msg = client.post(
            "/api/v1/messages",
            headers={**_headers(alice), "Idempotency-Key": "sp-self-1"},
            json={"content": "明天得下功夫去做啦"},
        ).json()
        partner_msg = client.post(
            "/api/v1/messages",
            headers={**_headers(bob), "Idempotency-Key": "sp-partner-1"},
            json={"content": "抱抱老公"},
        ).json()

        # Turn 1 + Turn 2 anchored to Alice's OWN message
        r1 = client.post(
            "/api/v1/mamai/messages",
            headers=_headers(alice),
            json={"content": "我这样发会不会太生硬", "selected_message_id": self_msg["id"]},
        )
        assert r1.status_code == 200
        r2 = client.post(
            "/api/v1/mamai/messages",
            headers=_headers(alice),
            json={"content": "帮我再润色一下"},
        )
        assert r2.status_code == 200

        # Switch anchor to Bob's message (auto-rotates episode)
        r3 = client.post(
            "/api/v1/mamai/messages",
            headers=_headers(alice),
            json={"content": "怎么回这一句", "selected_message_id": partner_msg["id"]},
        )
        assert r3.status_code == 200

    chat_prompts = [
        msgs for msgs in captured_prompts if any("mamai-chat" in str(m["content"]) for m in msgs)
    ]
    assert len(chat_prompts) == 3
    # ADR-0020: anchored couple messages are read-only data in the user
    # message, never system instructions; sender attribution is preserved.
    turn2_sys = "\n".join(m["content"] for m in chat_prompts[1] if m["role"] == "system")
    turn2_user = "\n".join(m["content"] for m in chat_prompts[1] if m["role"] == "user")
    assert "我发给伴侣的消息：明天得下功夫去做啦" in turn2_user
    assert "我发给伴侣的消息：明天得下功夫去做啦" not in turn2_sys
    assert "伴侣发来的消息" not in turn2_user

    turn3_sys = "\n".join(m["content"] for m in chat_prompts[2] if m["role"] == "system")
    turn3_user = "\n".join(m["content"] for m in chat_prompts[2] if m["role"] == "user")
    assert "伴侣发来的消息：抱抱老公" in turn3_user
    assert "伴侣发来的消息：抱抱老公" not in turn3_sys
    engine.dispose()


def test_start_new_topic_defers_episode_compaction_to_background(
    auth_runtime: tuple[TestClient, sessionmaker[Session]],
    monkeypatch,
) -> None:
    from app.mamai.service import MaMaiService
    from app.models.mamai import AssistantEpisode

    client, session_factory = auth_runtime
    alice = _register(client, "async-compact@example.com", "阿梨")

    first = client.post(
        "/api/v1/mamai/messages",
        headers=_headers(alice),
        json={"content": "今天工作有点累，想聊两句"},
    )
    assert first.status_code == 200
    old_ep_id = first.json()["active_episode"]["id"]

    compact_calls = {"count": 0}
    orig_compact = client.app.state.ai_harness.compact_episode  # type: ignore[union-attr]

    def spy_compact(turns, *, previous_summary=None):
        compact_calls["count"] += 1
        return orig_compact(turns, previous_summary=previous_summary)

    monkeypatch.setattr(client.app.state.ai_harness, "compact_episode", spy_compact)  # type: ignore[union-attr]

    scheduled: list[str] = []
    with session_factory() as session:
        svc = MaMaiService(session, client.app.state.settings, client.app.state.ai_harness)  # type: ignore[union-attr]
        res = svc.start_new_topic(
            user_id=alice["user"]["id"],
            schedule_compaction=scheduled.append,
        )
        assert res.active_episode.id != old_ep_id
        # Synchronous path must NOT block on compact_episode when scheduler is provided.
        assert compact_calls["count"] == 0
        assert scheduled == [old_ep_id]

    with session_factory() as bg_session:
        bg_svc = MaMaiService(
            bg_session,
            client.app.state.settings,  # type: ignore[union-attr]
            client.app.state.ai_harness,  # type: ignore[union-attr]
        )
        bg_svc.compact_episode_by_id(episode_id=scheduled[0])

    assert compact_calls["count"] == 1
    with session_factory() as verify_session:
        archived = verify_session.get(AssistantEpisode, old_ep_id)
        assert archived is not None
        assert archived.status == "archived"
        assert archived.summary

    # Also verify HTTP /episodes/new schedules and completes background compaction cleanly.
    second = client.post(
        "/api/v1/mamai/messages",
        headers=_headers(alice),
        json={"content": "继续聊第二段"},
    )
    assert second.status_code == 200
    second_ep_id = second.json()["active_episode"]["id"]

    topic_resp = client.post("/api/v1/mamai/episodes/new", headers=_headers(alice), json={})
    assert topic_resp.status_code == 200
    with session_factory() as verify_session:
        archived2 = verify_session.get(AssistantEpisode, second_ep_id)
        assert archived2 is not None
        assert archived2.status == "archived"
        assert archived2.summary


def test_mamai_client_request_id_replay_does_not_duplicate(
    auth_runtime: tuple[TestClient, sessionmaker[Session]],
) -> None:
    client, _ = auth_runtime
    alice = _register(client, "alice@example.com", "阿狸")
    payload = {"content": "今天有点累", "client_request_id": "req-replay-0001"}
    first = client.post("/api/v1/mamai/messages", headers=_headers(alice), json=payload)
    assert first.status_code == 200, first.text
    second = client.post("/api/v1/mamai/messages", headers=_headers(alice), json=payload)
    assert second.status_code == 200, second.text
    assert second.json()["user_message"]["id"] == first.json()["user_message"]["id"]
    assert second.json()["assistant_message"]["id"] == first.json()["assistant_message"]["id"]
    history = client.get("/api/v1/mamai/messages", headers=_headers(alice)).json()
    assert [i["role"] for i in history["items"]] == ["user", "assistant"]
