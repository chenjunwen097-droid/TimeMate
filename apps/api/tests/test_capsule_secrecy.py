"""Capsule secrecy: recipient sees content only after unsealing.

Williams 定：「拆了之后才能看到里面的文字和语音」. Server must not ship
an unopened capsule's text / voice URL / transcript to the recipient via
list, detail, summary, WS, common memories, or MaMai-adjacent exits.
The sender always sees their own capsule.
"""

from fastapi.testclient import TestClient
from sqlalchemy.orm import Session, sessionmaker

SECRET = "拆开之前不许看到的胶囊文字"


class FakeSharedMediaStorage:
    def create_download_url(self, *, object_key: str) -> str:
        return f"http://media.test/download/{object_key}"


def register(client: TestClient, email: str, nickname: str = "昵称") -> dict:
    response = client.post(
        "/api/v1/auth/register",
        json={
            "email": email,
            "password": "correct horse battery staple",
            "nickname": nickname,
        },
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


def setup_couple(client: TestClient) -> tuple[dict, dict, dict]:
    client.app.state.media_storage = FakeSharedMediaStorage()
    alice = register(client, "alice@example.com", "阿梨")
    bob = register(client, "bob@example.com", "小柏")
    couple = pair_users(client, alice, bob)
    return alice, bob, couple


def send_capsule(client: TestClient, alice: dict, couple: dict) -> dict:
    object_key = f"shared-media/{couple['id']}/capsule-voice.m4a"
    response = client.post(
        "/api/v1/messages",
        headers={**headers(alice), "Idempotency-Key": "capsule-secrecy-0001"},
        json={
            "content": SECRET,
            "message_type": "capsule",
            "metadata": {
                "emotion": "missing",
                "source": "voice",
                "duration_ms": 12_000,
                "sealed": True,
                "object_key": object_key,
                "content_type": "audio/m4a",
            },
        },
    )
    assert response.status_code == 201, response.text
    return response.json()


def assert_sealed_message(item: dict) -> None:
    assert item["content"] == ""
    assert item["capsule_sealed"] is True
    assert item["capsule_opened"] is False
    assert "url" not in item["metadata"]
    assert "object_key" not in item["metadata"]
    assert "transcript" not in item["metadata"]
    # Meta info stays: duration is not content.
    assert item["metadata"]["duration_ms"] == 12_000
    assert SECRET not in str(item)


def test_recipient_cannot_see_unopened_capsule_anywhere(
    auth_runtime: tuple[TestClient, sessionmaker[Session]],
) -> None:
    client, _ = auth_runtime
    alice, bob, couple = setup_couple(client)
    capsule = send_capsule(client, alice, couple)

    # Sender send-response + list + detail keep full content.
    assert capsule["content"] == SECRET
    assert capsule["metadata"]["url"].endswith("capsule-voice.m4a")
    assert capsule["capsule_sealed"] is False
    alice_list = client.get("/api/v1/messages", headers=headers(alice)).json()
    assert alice_list["items"][-1]["content"] == SECRET
    assert "url" in alice_list["items"][-1]["metadata"]

    # Recipient: list / detail / summary are sealed.
    bob_list = client.get("/api/v1/messages", headers=headers(bob)).json()
    assert_sealed_message(bob_list["items"][-1])
    bob_detail = client.get(f"/api/v1/messages/{capsule['id']}", headers=headers(bob)).json()
    assert_sealed_message(bob_detail)
    bob_summary = client.get("/api/v1/messages/summary", headers=headers(bob)).json()
    assert_sealed_message(bob_summary["latest"])

    # Recipient common memories: no body, no voice URL, duration kept.
    bob_memories = client.get(
        "/api/v1/common-memories?filter=capsule", headers=headers(bob)
    ).json()["items"]
    assert len(bob_memories) == 1
    assert bob_memories[0]["body"] == ""
    assert bob_memories[0]["capsule_opened"] is False
    assert "url" not in (bob_memories[0]["media"] or {})
    assert (bob_memories[0]["media"] or {})["duration_ms"] == 12_000
    assert SECRET not in str(bob_memories)

    # Sender common memories keep body + URL.
    alice_memories = client.get(
        "/api/v1/common-memories?filter=capsule", headers=headers(alice)
    ).json()["items"]
    assert alice_memories[0]["body"] == SECRET
    assert alice_memories[0]["media"]["url"].endswith("capsule-voice.m4a")

    # Favorite toggle response must not leak either.
    fav = client.patch(
        f"/api/v1/common-memories/capsule/{capsule['id']}/favorite",
        headers=headers(bob),
        json={"favorite": True},
    ).json()
    assert fav["body"] == ""
    assert "url" not in (fav["media"] or {})
    fav_msg = client.patch(
        f"/api/v1/messages/{capsule['id']}/favorite",
        headers=headers(bob),
        json={"favorite": True},
    ).json()
    assert_sealed_message(fav_msg)

    # Capsule state PATCH without opening must not reveal.
    state = client.patch(
        f"/api/v1/common-memories/capsule/{capsule['id']}/state",
        headers=headers(bob),
        json={},
    ).json()
    assert state["body"] == ""
    assert "url" not in (state["media"] or {})
    assert state["capsule_opened"] is False

    # Transcribe stays unavailable for capsules.
    transcribe = client.post(f"/api/v1/messages/{capsule['id']}/transcribe", headers=headers(bob))
    assert transcribe.status_code == 422
    assert SECRET not in transcribe.text


def test_unseal_reveals_and_records_opened_at(
    auth_runtime: tuple[TestClient, sessionmaker[Session]],
) -> None:
    client, _ = auth_runtime
    alice, bob, couple = setup_couple(client)
    capsule = send_capsule(client, alice, couple)

    opened = client.post(f"/api/v1/messages/{capsule['id']}/capsule/open", headers=headers(bob))
    assert opened.status_code == 200, opened.text
    body = opened.json()
    assert body["content"] == SECRET
    assert body["metadata"]["url"].endswith("capsule-voice.m4a")
    assert body["capsule_sealed"] is False
    assert body["capsule_opened"] is True

    # After unsealing, recipient list/detail/memories reveal normally,
    # and the open time is recorded (recipient-side).
    bob_list = client.get("/api/v1/messages", headers=headers(bob)).json()
    assert bob_list["items"][-1]["content"] == SECRET
    assert "url" in bob_list["items"][-1]["metadata"]
    bob_memories = client.get(
        "/api/v1/common-memories?filter=capsule", headers=headers(bob)
    ).json()["items"]
    assert bob_memories[0]["body"] == SECRET
    assert bob_memories[0]["media"]["url"].endswith("capsule-voice.m4a")
    assert bob_memories[0]["capsule_opened"] is True
    assert bob_memories[0]["capsule_opened_at"] is not None
    opened_at = bob_memories[0]["capsule_opened_at"]

    # Idempotent: opening again keeps the first opened_at.
    again = client.post(f"/api/v1/messages/{capsule['id']}/capsule/open", headers=headers(bob))
    assert again.status_code == 200
    assert again.json()["content"] == SECRET
    bob_memories = client.get(
        "/api/v1/common-memories?filter=capsule", headers=headers(bob)
    ).json()["items"]
    assert bob_memories[0]["capsule_opened_at"] == opened_at

    # Sender weak receipt: boolean only, no opened_at.
    alice_memories = client.get(
        "/api/v1/common-memories?filter=capsule", headers=headers(alice)
    ).json()["items"]
    assert alice_memories[0]["capsule_opened"] is True
    assert alice_memories[0]["capsule_opened_at"] is None


def test_common_memory_state_open_also_reveals(
    auth_runtime: tuple[TestClient, sessionmaker[Session]],
) -> None:
    client, _ = auth_runtime
    alice, bob, couple = setup_couple(client)
    capsule = send_capsule(client, alice, couple)

    state = client.patch(
        f"/api/v1/common-memories/capsule/{capsule['id']}/state",
        headers=headers(bob),
        json={"opened": True},
    )
    assert state.status_code == 200, state.text
    assert state.json()["body"] == SECRET
    assert state.json()["media"]["url"].endswith("capsule-voice.m4a")
    assert state.json()["capsule_opened_at"] is not None


def test_only_recipient_can_unseal_and_third_party_gets_nothing(
    auth_runtime: tuple[TestClient, sessionmaker[Session]],
) -> None:
    client, _ = auth_runtime
    alice, bob, couple = setup_couple(client)
    capsule = send_capsule(client, alice, couple)

    # Sender cannot unseal own capsule (would forge the receipt).
    sender_open = client.post(
        f"/api/v1/messages/{capsule['id']}/capsule/open", headers=headers(alice)
    )
    assert sender_open.status_code == 403

    # Third party in another couple: detail/open/memories all empty/404.
    charlie = register(client, "charlie@example.com", "查理")
    dave = register(client, "dave@example.com", "大卫")
    pair_users(client, charlie, dave)
    detail = client.get(f"/api/v1/messages/{capsule['id']}", headers=headers(charlie))
    assert detail.status_code == 404
    assert SECRET not in detail.text
    open_resp = client.post(
        f"/api/v1/messages/{capsule['id']}/capsule/open", headers=headers(charlie)
    )
    assert open_resp.status_code == 404
    assert SECRET not in open_resp.text
    memories = client.get(
        "/api/v1/common-memories?filter=capsule", headers=headers(charlie)
    ).json()["items"]
    assert memories == []

    # Non-capsule message cannot be "unsealed".
    text = client.post(
        "/api/v1/messages",
        headers={**headers(alice), "Idempotency-Key": "capsule-secrecy-text1"},
        json={"content": "普通消息"},
    ).json()
    bad = client.post(f"/api/v1/messages/{text['id']}/capsule/open", headers=headers(bob))
    assert bad.status_code == 422


def test_reply_preview_does_not_leak_sealed_capsule(
    auth_runtime: tuple[TestClient, sessionmaker[Session]],
) -> None:
    client, _ = auth_runtime
    alice, bob, couple = setup_couple(client)
    capsule = send_capsule(client, alice, couple)
    reply = client.post(
        "/api/v1/messages",
        headers={**headers(alice), "Idempotency-Key": "capsule-secrecy-reply"},
        json={"content": "引用一下", "reply_to_id": capsule["id"]},
    )
    assert reply.status_code == 201, reply.text
    bob_list = client.get("/api/v1/messages", headers=headers(bob)).json()
    preview = bob_list["items"][-1]["reply_to"]
    assert preview["content"] == ""
    assert SECRET not in str(bob_list)
    alice_list = client.get("/api/v1/messages", headers=headers(alice)).json()
    assert alice_list["items"][-1]["reply_to"]["content"] == SECRET


def test_websocket_event_sealed_for_recipient_full_for_sender(
    auth_runtime: tuple[TestClient, sessionmaker[Session]],
) -> None:
    client, _ = auth_runtime
    alice, bob, couple = setup_couple(client)
    live_path = f"/api/v1/messages/live/{couple['id']}"

    def wait_message_new(websocket) -> dict:
        for _ in range(5):
            websocket.send_text("ping")
            while True:
                event = websocket.receive_json()
                if event["type"] == "message.new":
                    return event
                assert event["type"] == "pong"
                break
        raise AssertionError("no message.new")

    with (
        client.websocket_connect(live_path, headers=headers(alice)) as alice_live,
        client.websocket_connect(live_path, headers=headers(bob)) as bob_live,
    ):
        capsule = send_capsule(client, alice, couple)
        alice_event = wait_message_new(alice_live)
        bob_event = wait_message_new(bob_live)

    assert alice_event["data"]["id"] == capsule["id"]
    assert alice_event["data"]["content"] == SECRET
    assert "url" in alice_event["data"]["metadata"]
    assert_sealed_message(bob_event["data"])


def test_sealed_capsule_excluded_from_monitoring_and_guidance(
    auth_runtime: tuple[TestClient, sessionmaker[Session]],
) -> None:
    from app.monitoring.sentinel import is_analyzable_contribution

    client, session_factory = auth_runtime
    alice, bob, couple = setup_couple(client)
    capsule = send_capsule(client, alice, couple)

    from app.models import Message

    with session_factory() as session:
        message = session.get(Message, capsule["id"])
        assert is_analyzable_contribution(message) is False

    guidance = client.post(
        f"/api/v1/messages/{capsule['id']}/response-guidance",
        headers=headers(bob),
    )
    assert guidance.status_code == 409
    assert SECRET not in guidance.text

    client.post(f"/api/v1/messages/{capsule['id']}/capsule/open", headers=headers(bob))
    with session_factory() as session:
        message = session.get(Message, capsule["id"])
        assert is_analyzable_contribution(message) is True
