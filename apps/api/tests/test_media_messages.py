from app.storage.private_audio import PresignedUpload
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session, sessionmaker


class FakeSharedMediaStorage:
    def create_upload_target(
        self,
        *,
        object_key: str,
        content_type: str,
        size_bytes: int,
    ) -> PresignedUpload:
        assert object_key.startswith("shared-media/")
        assert content_type == "image/jpeg"
        assert size_bytes == 1024
        return PresignedUpload(
            url=f"http://media.test/upload/{object_key}",
            headers={"Content-Type": content_type},
        )

    def create_download_url(self, *, object_key: str) -> str:
        return f"http://media.test/download/{object_key}"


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


def test_image_message_upload_target_and_signed_download(
    auth_runtime: tuple[TestClient, sessionmaker[Session]],
) -> None:
    client, _session_factory = auth_runtime
    client.app.state.media_storage = FakeSharedMediaStorage()
    alice = register(client, "alice@example.com")
    bob = register(client, "bob@example.com")
    pair_users(client, alice, bob)

    upload = client.post(
        "/api/v1/media/uploads",
        headers=headers(alice),
        json={
            "kind": "image",
            "content_type": "image/jpeg",
            "size_bytes": 1024,
            "file_name": "sunset.jpg",
        },
    )
    assert upload.status_code == 200
    target = upload.json()
    message = client.post(
        "/api/v1/messages",
        headers={**headers(alice), "Idempotency-Key": "image-message-0001"},
        json={
            "message_type": "image",
            "metadata": {
                "object_key": target["object_key"],
                "content_type": "image/jpeg",
                "file_name": "sunset.jpg",
                "size_bytes": 1024,
            },
        },
    )
    bob_messages = client.get("/api/v1/messages", headers=headers(bob)).json()

    assert message.status_code == 201
    assert message.json()["message_type"] == "image"
    assert message.json()["metadata"]["url"].startswith("http://media.test/download/")
    assert "object_key" not in message.json()["metadata"]
    assert bob_messages["items"][-1]["metadata"]["url"] == message.json()["metadata"]["url"]
    assert "object_key" not in bob_messages["items"][-1]["metadata"]


def test_status_card_photo_returns_a_signed_url_to_both_partners(
    auth_runtime: tuple[TestClient, sessionmaker[Session]],
) -> None:
    client, _session_factory = auth_runtime
    client.app.state.media_storage = FakeSharedMediaStorage()
    alice = register(client, "alice@example.com")
    bob = register(client, "bob@example.com")
    pair_users(client, alice, bob)
    couple_id = client.get("/api/v1/couples/me", headers=headers(alice)).json()["id"]
    object_key = f"shared-media/{couple_id}/sunset.jpg"

    published = client.post(
        "/api/v1/status-cards",
        headers=headers(alice),
        json={
            "emotion": "calm",
            "note": "一起看过的晚霞。",
            "has_photo": True,
            "photo_object_key": object_key,
        },
    )
    bob_view = client.get("/api/v1/status-cards", headers=headers(bob))

    assert published.status_code == 201
    assert published.json()["photo_url"] == f"http://media.test/download/{object_key}"
    assert "photo_object_key" not in published.json()
    assert bob_view.json()["partner"]["photo_url"] == published.json()["photo_url"]
    assert "photo_object_key" not in bob_view.json()["partner"]
    assert "photo_object_key" not in bob_view.json()["memories"][0]
