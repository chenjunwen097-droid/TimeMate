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


def pair_users(client: TestClient, first: dict, second: dict) -> None:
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


def create_message(client: TestClient, sender: dict) -> dict:
    response = client.post(
        "/api/v1/messages",
        headers={**headers(sender), "Idempotency-Key": "authorization-message-01"},
        json={"content": "只应该被伴侣看到。"},
    )
    assert response.status_code == 201
    return response.json()


def test_non_member_cannot_list_send_read_or_infer_message_existence(
    auth_runtime: tuple[TestClient, sessionmaker[Session]],
) -> None:
    client, _session_factory = auth_runtime
    alice = register(client, "alice@example.com")
    bob = register(client, "bob@example.com")
    charlie = register(client, "charlie@example.com")
    pair_users(client, alice, bob)
    message = create_message(client, alice)

    send = client.post(
        "/api/v1/messages",
        headers={**headers(charlie), "Idempotency-Key": "charlie-message-0001"},
        json={"content": "我不应该发送成功。"},
    )
    list_messages = client.get("/api/v1/messages", headers=headers(charlie))
    detail = client.get(
        f"/api/v1/messages/{message['id']}",
        headers=headers(charlie),
    )
    read = client.post(
        f"/api/v1/messages/{message['id']}/read",
        headers=headers(charlie),
    )

    assert send.status_code == 403
    assert send.json()["error"]["code"] == "not_couple_member"
    assert list_messages.status_code == 403
    assert list_messages.json()["error"]["code"] == "not_couple_member"
    assert detail.status_code == 404
    assert detail.json()["error"]["code"] == "message_not_found"
    assert read.status_code == 404
    assert read.json()["error"]["code"] == "message_not_found"
    assert message["content"] not in detail.text
    assert message["content"] not in read.text


def test_member_of_another_couple_cannot_infer_message_details(
    auth_runtime: tuple[TestClient, sessionmaker[Session]],
) -> None:
    client, _session_factory = auth_runtime
    alice = register(client, "alice@example.com")
    bob = register(client, "bob@example.com")
    dave = register(client, "dave@example.com")
    eve = register(client, "eve@example.com")
    pair_users(client, alice, bob)
    pair_users(client, dave, eve)
    alice_message = create_message(client, alice)

    detail = client.get(
        f"/api/v1/messages/{alice_message['id']}",
        headers=headers(eve),
    )
    read = client.post(
        f"/api/v1/messages/{alice_message['id']}/read",
        headers=headers(dave),
    )

    assert detail.status_code == 404
    assert read.status_code == 404
    assert detail.json() == read.json()
    assert detail.json()["error"]["code"] == "message_not_found"
