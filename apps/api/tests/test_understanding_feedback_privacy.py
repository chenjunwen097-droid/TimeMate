from app.models import Message, UnderstandingFeedback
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


def test_feedback_creates_no_message_or_partner_event_and_keeps_one_latest_row(
    auth_runtime: tuple[TestClient, sessionmaker[Session]],
) -> None:
    client, session_factory = auth_runtime
    alice = register(client, "alice@example.com")
    bob = register(client, "bob@example.com")
    couple = pair_users(client, alice, bob)
    source = send_message(
        client,
        alice,
        "你愿意的话，告诉我你现在的理解。",
        "feedback-privacy-source-0001",
    )
    live_path = f"/api/v1/messages/live/{couple['id']}"

    with client.websocket_connect(live_path, headers=headers(alice)) as alice_live:
        first = client.put(
            f"/api/v1/messages/{source['id']}/understanding-feedback",
            headers=headers(bob),
            json={"state": "need_more_time"},
        )
        second = client.put(
            f"/api/v1/messages/{source['id']}/understanding-feedback",
            headers=headers(bob),
            json={"state": "understood"},
        )

        alice_live.send_text("ping")
        assert alice_live.receive_json() == {"type": "pong"}

    assert first.status_code == 200
    assert second.status_code == 200
    sender_view = client.get(
        f"/api/v1/messages/{source['id']}",
        headers=headers(alice),
    )
    assert sender_view.json()["understanding_feedback"]["state"] == "understood"
    assert set(sender_view.json()["understanding_feedback"]) == {
        "message_id",
        "receiver_id",
        "state",
        "updated_at",
    }

    with session_factory() as session:
        assert session.scalar(select(func.count()).select_from(Message)) == 1
        assert session.scalar(select(func.count()).select_from(UnderstandingFeedback)) == 1

    list_view = client.get("/api/v1/messages", headers=headers(alice))
    assert list_view.status_code == 200
    assert list_view.json()["items"][0]["understanding_feedback"]["state"] == ("understood")


def test_non_member_and_sender_cannot_manage_feedback(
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
        alice,
        "这属于我和 Bob 的对话。",
        "feedback-private-source-0001",
    )

    outsider_responses = []
    for outsider in (charlie, eve):
        outsider_responses.append(
            client.put(
                f"/api/v1/messages/{source['id']}/understanding-feedback",
                headers=headers(outsider),
                json={"state": "understood"},
            )
        )
        outsider_responses.append(
            client.delete(
                f"/api/v1/messages/{source['id']}/understanding-feedback",
                headers=headers(outsider),
            )
        )

    own_put = client.put(
        f"/api/v1/messages/{source['id']}/understanding-feedback",
        headers=headers(alice),
        json={"state": "understood"},
    )
    own_delete = client.delete(
        f"/api/v1/messages/{source['id']}/understanding-feedback",
        headers=headers(alice),
    )

    assert [response.status_code for response in outsider_responses] == [
        404,
        404,
        404,
        404,
    ]
    assert len({response.text for response in outsider_responses}) == 1
    assert all(
        response.json()["error"]["code"] == "message_not_found" for response in outsider_responses
    )
    assert own_put.status_code == 422
    assert own_delete.status_code == 422
    assert own_put.json()["error"]["code"] == "feedback_requires_received_message"
