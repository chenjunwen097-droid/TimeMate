from app.models import Message
from fastapi.testclient import TestClient
from sqlalchemy import func, select
from sqlalchemy.orm import Session, sessionmaker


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


def send_message(
    client: TestClient,
    sender: dict,
    content: str,
    idempotency_key: str,
) -> dict:
    response = client.post(
        "/api/v1/messages",
        headers={**headers(sender), "Idempotency-Key": idempotency_key},
        json={"content": content},
    )
    assert response.status_code == 201
    return response.json()


def test_non_members_and_other_couple_members_cannot_infer_message_existence(
    auth_runtime: tuple[TestClient, sessionmaker[Session]],
) -> None:
    client, _session_factory = auth_runtime
    alice = register(client, "alice@example.com")
    bob = register(client, "bob@example.com")
    charlie = register(client, "charlie@example.com")
    dave = register(client, "dave@example.com")
    eve = register(client, "eve@example.com")
    pair_users(client, alice, bob)
    pair_users(client, dave, eve)
    source = send_message(
        client,
        bob,
        "这段内容不应透露给 Couple 之外的人。",
        "guidance-private-source-0001",
    )

    responses = []
    for outsider in (charlie, eve):
        responses.append(
            client.post(
                f"/api/v1/messages/{source['id']}/response-guidance",
                headers=headers(outsider),
            )
        )
        responses.append(
            client.post(
                f"/api/v1/messages/{source['id']}/response-guidance/check",
                headers=headers(outsider),
                json={"draft": "我想回应这条消息。"},
            )
        )

    assert [response.status_code for response in responses] == [404, 404, 404, 404]
    assert len({response.text for response in responses}) == 1
    assert all(response.json()["error"]["code"] == "message_not_found" for response in responses)
    assert all(source["content"] not in response.text for response in responses)


def test_guidance_and_failed_generation_create_no_message_or_partner_event(
    auth_runtime: tuple[TestClient, sessionmaker[Session]],
) -> None:
    client, session_factory = auth_runtime
    alice = register(client, "alice@example.com")
    bob = register(client, "bob@example.com")
    couple = pair_users(client, alice, bob)
    source = send_message(
        client,
        bob,
        "我今天真的有点累，晚一点再聊。",
        "guidance-private-event-source",
    )
    live_path = f"/api/v1/messages/live/{couple['id']}"

    with client.websocket_connect(live_path, headers=headers(bob)) as bob_live:
        generated = client.post(
            f"/api/v1/messages/{source['id']}/response-guidance",
            headers=headers(alice),
        )
        assert generated.status_code == 200
        checked = client.post(
            f"/api/v1/messages/{source['id']}/response-guidance/check",
            headers=headers(alice),
            json={"draft": "听起来你今天很累。我不确定原因，晚一点方便聊聊吗？"},
        )
        assert checked.status_code == 200

        bob_live.send_text("ping")
        assert bob_live.receive_json() == {"type": "pong"}

    with session_factory() as session:
        assert session.scalar(select(func.count()).select_from(Message)) == 1

    class FailingProvider:
        def build_response_guidance(self, _received_text: str):
            raise RuntimeError("provider unavailable")

        def check_response_draft(self, _draft: str):
            raise RuntimeError("provider unavailable")

    client.app.state.response_guidance_provider = FailingProvider()
    with client.websocket_connect(live_path, headers=headers(bob)) as bob_live:
        failed = client.post(
            f"/api/v1/messages/{source['id']}/response-guidance",
            headers=headers(alice),
        )
        assert failed.status_code == 502
        assert failed.json()["error"]["code"] == "guidance_failed"

        bob_live.send_text("ping")
        assert bob_live.receive_json() == {"type": "pong"}

    with session_factory() as session:
        assert session.scalar(select(func.count()).select_from(Message)) == 1


def test_explicit_send_is_the_only_path_that_creates_and_broadcasts_reply(
    auth_runtime: tuple[TestClient, sessionmaker[Session]],
) -> None:
    client, session_factory = auth_runtime
    alice = register(client, "alice@example.com")
    bob = register(client, "bob@example.com")
    couple = pair_users(client, alice, bob)
    source = send_message(
        client,
        bob,
        "今晚可能没什么力气说话了。",
        "guidance-explicit-source-0001",
    )
    generated = client.post(
        f"/api/v1/messages/{source['id']}/response-guidance",
        headers=headers(alice),
    )
    assert generated.status_code == 200
    edited_reply = f"{generated.json()['guidance']['empathy']} 我先不追问，你方便时再告诉我。"
    live_path = f"/api/v1/messages/live/{couple['id']}"

    with session_factory() as session:
        assert session.scalar(select(func.count()).select_from(Message)) == 1

    with client.websocket_connect(live_path, headers=headers(bob)) as bob_live:
        sent = client.post(
            "/api/v1/messages",
            headers={
                **headers(alice),
                "Idempotency-Key": "guidance-explicit-send-0001",
            },
            json={"content": edited_reply},
        )
        assert sent.status_code == 201

        bob_live.send_text("ping")
        while True:
            event = bob_live.receive_json()
            if event["type"] == "message.new":
                break
            assert event["type"] == "pong"

    assert event["data"]["id"] == sent.json()["id"]
    assert event["data"]["content"] == edited_reply
    assert event["data"]["message_type"] == "text"
    with session_factory() as session:
        assert session.scalar(select(func.count()).select_from(Message)) == 2
