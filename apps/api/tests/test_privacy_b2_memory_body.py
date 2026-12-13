"""Ticket 01 (B2): recalled message body must not leak via metadata.memory_body."""

from fastapi.testclient import TestClient
from sqlalchemy.orm import Session, sessionmaker


def _register(client: TestClient, email: str) -> dict:
    response = client.post(
        "/api/v1/auth/register",
        json={"email": email, "password": "correct horse battery staple"},
    )
    assert response.status_code == 201
    return response.json()


def _headers(tokens: dict) -> dict[str, str]:
    return {"Authorization": f"Bearer {tokens['access_token']}"}


def _pair(client: TestClient, first: dict, second: dict) -> None:
    invitation = client.post("/api/v1/couples/invitations", headers=_headers(first))
    assert invitation.status_code == 201
    paired = client.post(
        "/api/v1/couples/bind",
        headers=_headers(second),
        json={"code": invitation.json()["code"]},
    )
    assert paired.status_code == 201


def test_recalled_favorite_body_not_returned_to_either_partner(
    auth_runtime: tuple[TestClient, sessionmaker[Session]],
) -> None:
    client, _session_factory = auth_runtime
    alice = _register(client, "alice-b2@example.com")
    bob = _register(client, "bob-b2@example.com")
    _pair(client, alice, bob)

    secret = "撤回后不该再被对方看到的原文"
    sent = client.post(
        "/api/v1/messages",
        headers={**_headers(alice), "Idempotency-Key": "b2-message-0001"},
        json={"content": secret},
    )
    assert sent.status_code == 201
    message_id = sent.json()["id"]

    # Bob favorites it, then Alice recalls: server keeps memory_body internally.
    favorited = client.patch(
        f"/api/v1/messages/{message_id}/favorite",
        headers=_headers(bob),
        json={"favorite": True},
    )
    assert favorited.status_code == 200
    recalled = client.delete(f"/api/v1/messages/{message_id}", headers=_headers(alice))
    assert recalled.status_code == 204

    for tokens in (alice, bob):
        listing = client.get("/api/v1/messages", headers=_headers(tokens))
        assert listing.status_code == 200
        item = next(m for m in listing.json()["items"] if m["id"] == message_id)
        assert item["content"] == ""
        assert "memory_body" not in item["metadata"]
        assert secret not in listing.text

        detail = client.get(f"/api/v1/messages/{message_id}", headers=_headers(tokens))
        assert detail.status_code == 200
        assert detail.json()["content"] == ""
        assert "memory_body" not in detail.json()["metadata"]
        assert secret not in detail.text

    summary = client.get("/api/v1/messages/summary", headers=_headers(bob))
    assert summary.status_code == 200
    assert secret not in summary.text


def test_reply_preview_of_recalled_message_has_no_body(
    auth_runtime: tuple[TestClient, sessionmaker[Session]],
) -> None:
    client, _session_factory = auth_runtime
    alice = _register(client, "alice-b2r@example.com")
    bob = _register(client, "bob-b2r@example.com")
    _pair(client, alice, bob)

    secret = "被引用后撤回的原文"
    sent = client.post(
        "/api/v1/messages",
        headers={**_headers(alice), "Idempotency-Key": "b2-reply-0001"},
        json={"content": secret},
    )
    assert sent.status_code == 201
    reply = client.post(
        "/api/v1/messages",
        headers={**_headers(bob), "Idempotency-Key": "b2-reply-0002"},
        json={"content": "收到", "reply_to_id": sent.json()["id"]},
    )
    assert reply.status_code == 201
    recalled = client.delete(
        f"/api/v1/messages/{sent.json()['id']}", headers=_headers(alice)
    )
    assert recalled.status_code == 204

    listing = client.get("/api/v1/messages", headers=_headers(bob))
    assert listing.status_code == 200
    assert secret not in listing.text
    reply_item = next(m for m in listing.json()["items"] if m["id"] == reply.json()["id"])
    assert reply_item["reply_to"]["content"] == ""
