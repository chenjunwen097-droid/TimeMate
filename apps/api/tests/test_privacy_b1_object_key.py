"""Ticket 03 (B1): object_key prefix authorization + metadata whitelist."""

import json

from app.models import Message
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session, sessionmaker


class _FakeMediaStorage:
    def create_download_url(self, *, object_key: str) -> str:
        return f"http://media.test/download/{object_key}"

    def object_exists(self, *, object_key: str) -> bool:
        return False

    def get_bytes(self, *, object_key: str) -> bytes | None:
        return None

    def put_bytes(self, *, object_key: str, data: bytes, content_type: str) -> bool:
        return False


def _register(client: TestClient, email: str) -> dict:
    response = client.post(
        "/api/v1/auth/register",
        json={"email": email, "password": "correct horse battery staple"},
    )
    assert response.status_code == 201
    return response.json()


def _headers(tokens: dict) -> dict[str, str]:
    return {"Authorization": f"Bearer {tokens['access_token']}"}


def _pair(client: TestClient, first: dict, second: dict) -> str:
    invitation = client.post("/api/v1/couples/invitations", headers=_headers(first))
    assert invitation.status_code == 201
    paired = client.post(
        "/api/v1/couples/bind",
        headers=_headers(second),
        json={"code": invitation.json()["code"]},
    )
    assert paired.status_code == 201
    return paired.json()["id"]


def _send_image(client: TestClient, tokens: dict, key: str, object_key: str):
    return client.post(
        "/api/v1/messages",
        headers={**_headers(tokens), "Idempotency-Key": key},
        json={
            "message_type": "image",
            "metadata": {
                "object_key": object_key,
                "content_type": "image/jpeg",
                "file_name": "x.jpg",
                "size_bytes": 10,
            },
        },
    )


def test_message_rejects_foreign_and_private_object_keys(
    auth_runtime: tuple[TestClient, sessionmaker[Session]],
) -> None:
    client, _sf = auth_runtime
    client.app.state.media_storage = _FakeMediaStorage()
    alice = _register(client, "alice-b1@example.com")
    bob = _register(client, "bob-b1@example.com")
    couple_id = _pair(client, alice, bob)

    foreign = _send_image(
        client, alice, "b1-foreign-0001", "shared-media/other-couple/secret.jpg"
    )
    assert foreign.status_code == 422
    assert foreign.json()["error"]["code"] == "invalid_object_key"

    private = _send_image(
        client,
        alice,
        "b1-private-0001",
        f"private-vent-audio/{bob['user']['id']}/attempt.m4a",
    )
    assert private.status_code == 422

    traversal = _send_image(
        client, alice, "b1-trav-00001", f"shared-media/{couple_id}/../other/secret.jpg"
    )
    assert traversal.status_code == 422

    own = _send_image(
        client, alice, "b1-own-000001", f"shared-media/{couple_id}/photo.jpg"
    )
    assert own.status_code == 201
    assert own.json()["metadata"]["url"].endswith(f"shared-media/{couple_id}/photo.jpg")
    assert "object_key" not in own.json()["metadata"]


def test_client_cannot_forge_reserved_metadata_fields(
    auth_runtime: tuple[TestClient, sessionmaker[Session]],
) -> None:
    client, session_factory = auth_runtime
    alice = _register(client, "alice-b1m@example.com")
    bob = _register(client, "bob-b1m@example.com")
    _pair(client, alice, bob)

    sent = client.post(
        "/api/v1/messages",
        headers={**_headers(alice), "Idempotency-Key": "b1-meta-00001"},
        json={
            "content": "hi",
            "metadata": {
                "transcript": "伪造转写",
                "caption": "伪造画面",
                "memory_body": "伪造回忆",
                "vocal_emotion": "angry",
                "background_vocal_emotion_checked": True,
                "url": "http://evil.test/x",
                "unknown_field": "drop me",
            },
        },
    )
    assert sent.status_code == 201
    assert sent.json()["metadata"] == {}
    with session_factory() as session:
        stored = session.get(Message, sent.json()["id"])
        assert stored is not None
        assert stored.message_metadata == {}


def test_status_card_and_darkroom_print_reject_foreign_keys(
    auth_runtime: tuple[TestClient, sessionmaker[Session]],
) -> None:
    client, _sf = auth_runtime
    client.app.state.media_storage = _FakeMediaStorage()
    alice = _register(client, "alice-b1s@example.com")
    bob = _register(client, "bob-b1s@example.com")
    couple_id = _pair(client, alice, bob)

    bad_card = client.post(
        "/api/v1/status-cards",
        headers=_headers(alice),
        json={
            "emotion": "calm",
            "note": "x",
            "has_photo": True,
            "photo_object_key": "shared-media/other-couple/secret.jpg",
        },
    )
    assert bad_card.status_code == 422
    assert bad_card.json()["error"]["code"] == "invalid_object_key"

    good_card = client.post(
        "/api/v1/status-cards",
        headers=_headers(alice),
        json={
            "emotion": "calm",
            "note": "x",
            "has_photo": True,
            "photo_object_key": f"shared-media/{couple_id}/sunset.jpg",
        },
    )
    assert good_card.status_code == 201
    assert good_card.json()["photo_url"].endswith("sunset.jpg")

    bad_print = client.post(
        "/api/v1/room/darkroom/prints",
        headers=_headers(bob),
        json={
            "source_type": "status_card",
            "source_id": good_card.json()["id"],
            "photo_object_key": f"private-vent-audio/{alice['user']['id']}/a.m4a",
            "caption": "x",
        },
    )
    assert bad_print.status_code == 422
    assert bad_print.json()["error"]["code"] == "invalid_object_key"


def test_legacy_poisoned_keys_are_never_signed(
    auth_runtime: tuple[TestClient, sessionmaker[Session]],
) -> None:
    """Rows written before B1 (or by other bugs) must not yield download URLs."""
    client, session_factory = auth_runtime
    client.app.state.media_storage = _FakeMediaStorage()
    alice = _register(client, "alice-b1l@example.com")
    bob = _register(client, "bob-b1l@example.com")
    couple_id = _pair(client, alice, bob)

    with session_factory() as session:
        session.add(
            Message(
                couple_id=couple_id,
                sender_id=alice["user"]["id"],
                content="",
                message_type="image",
                metadata_json=json.dumps(
                    {
                        "object_key": "private-vent-audio/victim/secret.m4a",
                        "content_type": "image/jpeg",
                        "url": "http://evil.test/forged",
                    }
                ),
                idempotency_key="b1-legacy-0001",
            )
        )
        session.commit()

    listing = client.get("/api/v1/messages", headers=_headers(bob))
    assert listing.status_code == 200
    item = listing.json()["items"][-1]
    assert "url" not in item["metadata"]
    assert "secret.m4a" not in listing.text
    assert "evil.test" not in listing.text
