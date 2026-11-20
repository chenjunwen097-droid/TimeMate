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
    client.post(
        "/api/v1/couples/bind",
        headers=headers(second),
        json={"code": invitation.json()["code"]},
    )


def send_text(client: TestClient, tokens: dict, content: str, key: str) -> dict:
    response = client.post(
        "/api/v1/messages",
        headers={**headers(tokens), "Idempotency-Key": key},
        json={"content": content},
    )
    assert response.status_code == 201
    return response.json()


def test_quote_edit_favorite_and_recall_are_reflected_for_both_partners(
    auth_runtime: tuple[TestClient, sessionmaker[Session]],
) -> None:
    client, _session_factory = auth_runtime
    alice = register(client, "alice@example.com")
    bob = register(client, "bob@example.com")
    pair_users(client, alice, bob)
    original = send_text(client, bob, "今晚可能晚一点回。", "interaction-original")
    reply = client.post(
        "/api/v1/messages",
        headers={**headers(alice), "Idempotency-Key": "interaction-reply"},
        json={"content": "好，我等你。", "reply_to_id": original["id"]},
    )
    assert reply.status_code == 201
    assert reply.json()["reply_to"]["id"] == original["id"]

    edited = client.patch(
        f"/api/v1/messages/{reply.json()['id']}",
        headers=headers(alice),
        json={"content": "好，我等你，不着急。"},
    )
    favorited = client.patch(
        f"/api/v1/messages/{reply.json()['id']}/favorite",
        headers=headers(bob),
        json={"favorite": True},
    )
    recalled = client.delete(
        f"/api/v1/messages/{reply.json()['id']}?scope=everyone",
        headers=headers(alice),
    )
    bob_messages = client.get("/api/v1/messages", headers=headers(bob)).json()["items"]

    assert edited.status_code == 200
    assert edited.json()["content"] == "好，我等你，不着急。"
    assert edited.json()["edited_at"] is not None
    assert favorited.status_code == 200
    assert favorited.json()["favorite"] is True
    assert recalled.status_code == 204
    assert bob_messages[-1]["recalled_at"] is not None
    assert bob_messages[-1]["content"] == ""
    assert bob_messages[-1]["favorite"] is True


def test_delete_for_me_hides_only_for_current_partner(
    auth_runtime: tuple[TestClient, sessionmaker[Session]],
) -> None:
    client, _session_factory = auth_runtime
    alice = register(client, "alice@example.com")
    bob = register(client, "bob@example.com")
    pair_users(client, alice, bob)
    message = send_text(client, alice, "这条只从我的列表里消失。", "delete-for-me")

    deleted = client.delete(
        f"/api/v1/messages/{message['id']}?scope=me",
        headers=headers(bob),
    )
    alice_messages = client.get("/api/v1/messages", headers=headers(alice)).json()["items"]
    bob_messages = client.get("/api/v1/messages", headers=headers(bob)).json()["items"]

    assert deleted.status_code == 204
    assert [item["id"] for item in alice_messages] == [message["id"]]
    assert bob_messages == []


def test_partner_cannot_edit_or_recall_my_message(
    auth_runtime: tuple[TestClient, sessionmaker[Session]],
) -> None:
    client, _session_factory = auth_runtime
    alice = register(client, "alice@example.com")
    bob = register(client, "bob@example.com")
    pair_users(client, alice, bob)
    message = send_text(client, alice, "只有发送者可以修改。", "ownership-check")

    edit = client.patch(
        f"/api/v1/messages/{message['id']}",
        headers=headers(bob),
        json={"content": "越权修改"},
    )
    recall = client.delete(
        f"/api/v1/messages/{message['id']}?scope=everyone",
        headers=headers(bob),
    )

    assert edit.status_code == 403
    assert recall.status_code == 403
