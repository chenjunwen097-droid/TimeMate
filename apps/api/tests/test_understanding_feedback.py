from fastapi.testclient import TestClient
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


def test_receiver_can_create_update_and_withdraw_latest_understanding_feedback(
    auth_runtime: tuple[TestClient, sessionmaker[Session]],
) -> None:
    client, _session_factory = auth_runtime
    alice = register(client, "alice@example.com")
    bob = register(client, "bob@example.com")
    pair_users(client, alice, bob)
    source = send_message(
        client,
        alice,
        "我刚才说的事情，你听明白了吗？",
        "feedback-source-0001",
    )

    created = client.put(
        f"/api/v1/messages/{source['id']}/understanding-feedback",
        headers=headers(bob),
        json={"state": "understood"},
    )
    updated = client.put(
        f"/api/v1/messages/{source['id']}/understanding-feedback",
        headers=headers(bob),
        json={"state": "need_clarification"},
    )
    sender_view = client.get(
        f"/api/v1/messages/{source['id']}",
        headers=headers(alice),
    )
    withdrawn = client.delete(
        f"/api/v1/messages/{source['id']}/understanding-feedback",
        headers=headers(bob),
    )
    after_withdraw = client.get(
        f"/api/v1/messages/{source['id']}",
        headers=headers(alice),
    )

    assert created.status_code == 200
    assert created.json()["state"] == "understood"
    assert updated.status_code == 200
    assert updated.json()["state"] == "need_clarification"
    assert sender_view.status_code == 200
    assert sender_view.json()["understanding_feedback"]["state"] == ("need_clarification")
    assert withdrawn.status_code == 204
    assert after_withdraw.json()["understanding_feedback"] is None
