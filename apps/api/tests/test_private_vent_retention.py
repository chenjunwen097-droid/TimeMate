from datetime import UTC, datetime, timedelta

from app.models import PrivateVentAudioAttempt, PrivateVentSession
from app.private_vent.retention import cleanup_private_vent_data
from fastapi.testclient import TestClient
from sqlalchemy import select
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


class EmptyStorage:
    def delete(self, _object_key: str) -> None:
        return None


class CleanupStorage:
    def __init__(self) -> None:
        self.created: list[dict] = []
        self.objects: set[str] = set()
        self.deleted: list[str] = []

    def create_upload_target(self, **kwargs):
        self.created.append(kwargs)
        self.objects.add(kwargs["object_key"])
        return {
            "url": "https://private-storage.example/upload",
            "method": "PUT",
            "headers": {"Content-Type": kwargs["content_type"]},
        }

    def object_exists(self, object_key: str) -> bool:
        return object_key in self.objects

    def download(self, _object_key: str) -> bytes:
        return b"private failed audio"

    def delete(self, object_key: str) -> None:
        self.deleted.append(object_key)
        self.objects.discard(object_key)


class FailingSpeech:
    def transcribe(self, _audio: bytes, _content_type: str):
        raise RuntimeError("transcription failed")


def test_expired_reflection_is_deleted_while_active_reflection_remains(
    auth_runtime: tuple[TestClient, sessionmaker[Session]],
) -> None:
    client, session_factory = auth_runtime
    alice = register(client, "alice@example.com")
    expired = client.post(
        "/api/v1/private-vents",
        headers=headers(alice),
        json={"text": "这段应该到期。"},
    ).json()
    active = client.post(
        "/api/v1/private-vents",
        headers=headers(alice),
        json={"text": "这段还没有到期。"},
    ).json()
    now = datetime.now(UTC)
    with session_factory() as session:
        expired_record = session.get(PrivateVentSession, expired["id"])
        assert expired_record is not None
        expired_record.expires_at = now - timedelta(seconds=1)
        session.commit()

    report = cleanup_private_vent_data(
        session_factory=session_factory,
        storage=EmptyStorage(),
        now=now,
    )

    assert report.reflections_deleted == 1
    with session_factory() as session:
        remaining = session.scalars(select(PrivateVentSession)).all()
        assert [item.id for item in remaining] == [active["id"]]
    assert (
        client.get(
            f"/api/v1/private-vents/{expired['id']}",
            headers=headers(alice),
        ).status_code
        == 404
    )
    replay = cleanup_private_vent_data(
        session_factory=session_factory,
        storage=EmptyStorage(),
        now=now,
    )
    assert replay.reflections_deleted == 0
    assert replay.audio_attempts_deleted == 0


def test_failed_audio_is_removed_after_retry_window(
    auth_runtime: tuple[TestClient, sessionmaker[Session]],
) -> None:
    client, session_factory = auth_runtime
    alice = register(client, "alice@example.com")
    storage = CleanupStorage()
    client.app.state.private_audio_storage = storage
    client.app.state.speech_to_text_provider = FailingSpeech()
    target = client.post(
        "/api/v1/private-vents/audio/uploads",
        headers=headers(alice),
        json={"content_type": "audio/m4a", "size_bytes": 1024},
    ).json()
    object_key = storage.created[0]["object_key"]
    failed = client.post(
        f"/api/v1/private-vents/audio/{target['attempt_id']}/transcribe",
        headers=headers(alice),
    )
    assert failed.status_code == 502
    assert object_key in storage.objects

    within_retry = cleanup_private_vent_data(
        session_factory=session_factory,
        storage=storage,
        now=datetime.now(UTC) + timedelta(minutes=30),
    )
    assert within_retry.audio_attempts_deleted == 0
    assert object_key in storage.objects

    cleanup_time = datetime.now(UTC) + timedelta(hours=2)
    report = cleanup_private_vent_data(
        session_factory=session_factory,
        storage=storage,
        now=cleanup_time,
    )

    assert report.audio_attempts_deleted == 1
    assert object_key in storage.deleted
    assert object_key not in storage.objects
    with session_factory() as session:
        assert session.get(PrivateVentAudioAttempt, target["attempt_id"]) is None
