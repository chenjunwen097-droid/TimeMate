import pytest
from fastapi.testclient import TestClient
from sqlalchemy import event
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, sessionmaker
from starlette.websockets import WebSocketDisconnect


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
    invitation = client.post(
        "/api/v1/couples/invitations",
        headers=headers(first),
    )
    assert invitation.status_code == 201
    paired = client.post(
        "/api/v1/couples/bind",
        headers=headers(second),
        json={"code": invitation.json()["code"]},
    )
    assert paired.status_code == 201
    return paired.json()


def wait_for_event(websocket, event_type: str, attempts: int = 5) -> dict:
    for _attempt in range(attempts):
        websocket.send_text("ping")
        while True:
            event = websocket.receive_json()
            if event["type"] == event_type:
                return event
            assert event["type"] == "pong"
            break
    raise AssertionError(f"Did not receive {event_type}")


def test_authenticated_member_can_open_live_channel(
    auth_runtime: tuple[TestClient, sessionmaker[Session]],
) -> None:
    client, _session_factory = auth_runtime
    alice = register(client, "alice@example.com")
    bob = register(client, "bob@example.com")
    couple = pair_users(client, alice, bob)
    live_path = f"/api/v1/messages/live/{couple['id']}"

    with pytest.raises(WebSocketDisconnect) as rejected:
        with client.websocket_connect(live_path) as websocket:
            websocket.receive_json()

    assert rejected.value.code == 4401

    with client.websocket_connect(live_path, headers=headers(alice)) as websocket:
        websocket.send_text("ping")
        assert websocket.receive_json() == {"type": "pong"}

    browser_protocols = [
        "timemate",
        f"access-token.{alice['access_token']}",
    ]
    with client.websocket_connect(
        live_path,
        subprotocols=browser_protocols,
    ) as websocket:
        websocket.send_text("ping")
        assert websocket.receive_json() == {"type": "pong"}


def test_non_member_cannot_subscribe_to_another_couples_events(
    auth_runtime: tuple[TestClient, sessionmaker[Session]],
) -> None:
    client, _session_factory = auth_runtime
    alice = register(client, "alice@example.com")
    bob = register(client, "bob@example.com")
    charlie = register(client, "charlie@example.com")
    dave = register(client, "dave@example.com")
    eve = register(client, "eve@example.com")
    alice_bob = pair_users(client, alice, bob)
    pair_users(client, dave, eve)
    live_path = f"/api/v1/messages/live/{alice_bob['id']}"

    for outsider in (charlie, eve):
        with pytest.raises(WebSocketDisconnect) as rejected:
            with client.websocket_connect(
                live_path,
                headers=headers(outsider),
            ) as websocket:
                websocket.send_text("ping")
                websocket.receive_json()

        assert rejected.value.code == 4403


def test_committed_message_is_broadcast_to_both_couple_members(
    auth_runtime: tuple[TestClient, sessionmaker[Session]],
) -> None:
    client, _session_factory = auth_runtime
    alice = register(client, "alice@example.com")
    bob = register(client, "bob@example.com")
    couple = pair_users(client, alice, bob)
    live_path = f"/api/v1/messages/live/{couple['id']}"

    with client.websocket_connect(live_path, headers=headers(alice)) as alice_live:
        sent = client.post(
            "/api/v1/messages",
            headers={**headers(alice), "Idempotency-Key": "live-to-alice-0001"},
            json={"content": "这条消息应该实时送达 Alice。"},
        )
        assert sent.status_code == 201
        message = sent.json()

        alice_event = wait_for_event(alice_live, "message.new")

    assert alice_event["data"]["id"] == message["id"]
    assert alice_event["data"]["content"] == message["content"]

    with client.websocket_connect(live_path, headers=headers(bob)) as bob_live:
        sent = client.post(
            "/api/v1/messages",
            headers={**headers(bob), "Idempotency-Key": "live-to-bob-0001"},
            json={"content": "这条消息应该实时送达 Bob。"},
        )
        assert sent.status_code == 201
        message = sent.json()

        bob_event = wait_for_event(bob_live, "message.new")

    assert bob_event["data"]["id"] == message["id"]
    assert bob_event["data"]["content"] == message["content"]
    restored = client.get(
        f"/api/v1/messages/{message['id']}",
        headers=headers(alice),
    )
    assert restored.status_code == 200
    assert restored.json()["id"] == message["id"]
    assert restored.json()["content"] == message["content"]
    assert restored.json()["sender_id"] == message["sender_id"]


def test_committed_read_event_is_broadcast(
    auth_runtime: tuple[TestClient, sessionmaker[Session]],
) -> None:
    client, _session_factory = auth_runtime
    alice = register(client, "alice@example.com")
    bob = register(client, "bob@example.com")
    couple = pair_users(client, alice, bob)
    sent = client.post(
        "/api/v1/messages",
        headers={**headers(alice), "Idempotency-Key": "read-live-message-0001"},
        json={"content": "读到这里时通知我。"},
    )
    assert sent.status_code == 201
    message = sent.json()
    live_path = f"/api/v1/messages/live/{couple['id']}"

    with client.websocket_connect(live_path, headers=headers(alice)) as alice_live:
        read = client.post(
            f"/api/v1/messages/{message['id']}/read",
            headers=headers(bob),
        )
        assert read.status_code == 200

        event = wait_for_event(alice_live, "message.read")

    assert event["data"]["message_id"] == message["id"]
    assert event["data"]["reader_id"] == bob["user"]["id"]
    assert event["data"]["read_at"] == read.json()["read_at"]


def test_failed_message_commit_does_not_broadcast(
    auth_runtime: tuple[TestClient, sessionmaker[Session]],
) -> None:
    client, _session_factory = auth_runtime
    alice = register(client, "alice@example.com")
    bob = register(client, "bob@example.com")
    couple = pair_users(client, alice, bob)
    live_path = f"/api/v1/messages/live/{couple['id']}"
    runtime_session_factory = client.app.state.session_factory

    def reject_commit(_session: Session) -> None:
        event.remove(runtime_session_factory, "before_commit", reject_commit)
        raise IntegrityError("forced commit failure", {}, RuntimeError("forced"))

    with client.websocket_connect(live_path, headers=headers(bob)) as bob_live:
        event.listen(runtime_session_factory, "before_commit", reject_commit)
        try:
            failed = client.post(
                "/api/v1/messages",
                headers={
                    **headers(alice),
                    "Idempotency-Key": "failed-commit-message-0001",
                },
                json={"content": "这次提交必须失败。"},
            )
        finally:
            if event.contains(runtime_session_factory, "before_commit", reject_commit):
                event.remove(runtime_session_factory, "before_commit", reject_commit)

        assert failed.status_code == 409
        assert failed.json()["error"]["code"] == "message_conflict"

        bob_live.send_text("ping")
        assert bob_live.receive_json() == {"type": "pong"}


def test_duplicate_connections_and_idempotent_replay_keep_one_message_record(
    auth_runtime: tuple[TestClient, sessionmaker[Session]],
) -> None:
    client, _session_factory = auth_runtime
    alice = register(client, "alice@example.com")
    bob = register(client, "bob@example.com")
    couple = pair_users(client, alice, bob)
    live_path = f"/api/v1/messages/live/{couple['id']}"

    with (
        client.websocket_connect(live_path, headers=headers(alice)) as first_live,
        client.websocket_connect(live_path, headers=headers(alice)) as second_live,
    ):
        first_send = client.post(
            "/api/v1/messages",
            headers={**headers(alice), "Idempotency-Key": "duplicate-live-0001"},
            json={"content": "只保存一次。"},
        )
        assert first_send.status_code == 201
        first_event = wait_for_event(first_live, "message.new")
        second_event = wait_for_event(second_live, "message.new")

        replay = client.post(
            "/api/v1/messages",
            headers={**headers(alice), "Idempotency-Key": "duplicate-live-0001"},
            json={"content": "只保存一次。"},
        )
        assert replay.status_code == 201
        assert replay.json()["id"] == first_send.json()["id"]

    assert first_event == second_event
    messages = client.get("/api/v1/messages", headers=headers(bob))
    assert messages.status_code == 200
    assert [item["id"] for item in messages.json()["items"]] == [first_send.json()["id"]]


def test_reconnect_then_rest_reload_recovers_missed_messages(
    auth_runtime: tuple[TestClient, sessionmaker[Session]],
) -> None:
    client, _session_factory = auth_runtime
    alice = register(client, "alice@example.com")
    bob = register(client, "bob@example.com")
    couple = pair_users(client, alice, bob)
    live_path = f"/api/v1/messages/live/{couple['id']}"

    with client.websocket_connect(live_path, headers=headers(bob)):
        pass

    sent = client.post(
        "/api/v1/messages",
        headers={**headers(alice), "Idempotency-Key": "offline-message-0001"},
        json={"content": "Bob 断线期间的消息。"},
    )
    assert sent.status_code == 201

    with client.websocket_connect(live_path, headers=headers(bob)):
        pass

    restored = client.get("/api/v1/messages", headers=headers(bob))
    assert restored.status_code == 200
    assert restored.json()["items"][0]["id"] == sent.json()["id"]
    assert restored.json()["items"][0]["content"] == sent.json()["content"]
