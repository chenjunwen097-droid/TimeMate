from datetime import UTC, datetime, timedelta

from app.models import PrivateVentAudioAttempt, PrivateVentSession
from app.providers.speech_to_text import TranscriptResult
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


class CleanupStorage:
    def __init__(self) -> None:
        self.created: list[dict] = []
        self.objects: dict[str, bytes] = {}
        self.deleted: list[str] = []
        self.fail_delete = False

    def create_upload_target(self, **kwargs):
        self.created.append(kwargs)
        return {
            "url": "https://private-storage.example/upload?temporary=1",
            "method": "PUT",
            "headers": {"Content-Type": kwargs["content_type"]},
        }

    def object_exists(self, object_key: str) -> bool:
        return object_key in self.objects

    def download(self, object_key: str) -> bytes:
        return self.objects[object_key]

    def delete(self, object_key: str) -> None:
        if self.fail_delete:
            raise RuntimeError("storage unavailable")
        self.deleted.append(object_key)
        self.objects.pop(object_key, None)


class Speech:
    def __init__(self, *, fail: bool = False) -> None:
        self.fail = fail
        self.calls = 0

    def transcribe(self, _audio: bytes, _content_type: str) -> TranscriptResult:
        self.calls += 1
        if self.fail:
            raise RuntimeError("speech failed")
        return TranscriptResult(text="清理成功后才算完成的转写。")


def setup_attempt(client: TestClient, tokens: dict, storage: CleanupStorage, speech: Speech):
    client.app.state.private_audio_storage = storage
    client.app.state.speech_to_text_provider = speech
    target = client.post(
        "/api/v1/private-vents/audio/uploads",
        headers=headers(tokens),
        json={"content_type": "audio/m4a", "size_bytes": 4096},
    ).json()
    object_key = storage.created[0]["object_key"]
    storage.objects[object_key] = b"private audio"
    return target, object_key


def test_cleanup_failure_never_marks_transcription_successful(
    auth_runtime: tuple[TestClient, sessionmaker[Session]],
) -> None:
    client, session_factory = auth_runtime
    alice = register(client, "alice@example.com")
    storage = CleanupStorage()
    target, object_key = setup_attempt(client, alice, storage, Speech())
    storage.fail_delete = True
    path = f"/api/v1/private-vents/audio/{target['attempt_id']}/transcribe"

    failed = client.post(path, headers=headers(alice))

    assert failed.status_code == 502
    assert failed.json()["error"]["code"] == "audio_cleanup_failed"
    assert "upload_url" not in failed.text
    assert object_key in storage.objects
    with session_factory() as session:
        attempt = session.get(PrivateVentAudioAttempt, target["attempt_id"])
        assert attempt is not None
        assert attempt.state == "failed"
        assert attempt.transcript == "清理成功后才算完成的转写。"
        assert session.scalar(select(func.count()).select_from(PrivateVentSession)) == 0

    storage.fail_delete = False
    retried = client.post(path, headers=headers(alice))
    assert retried.status_code == 200
    assert object_key not in storage.objects
    assert retried.json()["transcript"] == "清理成功后才算完成的转写。"


def test_failed_audio_is_deleted_after_retry_window_expires(
    auth_runtime: tuple[TestClient, sessionmaker[Session]],
) -> None:
    client, session_factory = auth_runtime
    alice = register(client, "alice@example.com")
    storage = CleanupStorage()
    speech = Speech(fail=True)
    target, object_key = setup_attempt(client, alice, storage, speech)
    path = f"/api/v1/private-vents/audio/{target['attempt_id']}/transcribe"
    assert client.post(path, headers=headers(alice)).status_code == 502

    with session_factory() as session:
        attempt = session.get(PrivateVentAudioAttempt, target["attempt_id"])
        assert attempt is not None
        attempt.retry_expires_at = datetime.now(UTC) - timedelta(seconds=1)
        session.commit()

    expired = client.post(path, headers=headers(alice))
    assert expired.status_code == 410
    assert expired.json()["error"]["code"] == "audio_retry_expired"
    assert object_key not in storage.objects
    assert speech.calls == 1
