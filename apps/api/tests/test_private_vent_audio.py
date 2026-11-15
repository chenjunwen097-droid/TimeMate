from datetime import UTC, datetime, timedelta

from app.models import Message, PrivateVentAudioAttempt, PrivateVentSession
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


class FakeAudioStorage:
    def __init__(self) -> None:
        self.created: list[dict] = []
        self.objects: dict[str, bytes] = {}
        self.deleted: list[str] = []

    def create_upload_target(self, **kwargs):
        self.created.append(kwargs)
        return {
            "url": "https://private-storage.example/upload?signature=temporary",
            "method": "PUT",
            "headers": {"Content-Type": kwargs["content_type"]},
        }

    def object_exists(self, object_key: str) -> bool:
        return object_key in self.objects

    def download(self, object_key: str) -> bytes:
        return self.objects[object_key]

    def delete(self, object_key: str) -> None:
        self.deleted.append(object_key)
        self.objects.pop(object_key, None)


class FakeSpeechToTextProvider:
    def __init__(self, text: str) -> None:
        self.text = text
        self.calls: list[tuple[bytes, str]] = []

    def transcribe(self, audio: bytes, content_type: str) -> TranscriptResult:
        self.calls.append((audio, content_type))
        return TranscriptResult(text=self.text)


class RetrySpeechToTextProvider:
    def __init__(self, text: str) -> None:
        self.text = text
        self.fail = True
        self.calls = 0

    def transcribe(self, _audio: bytes, _content_type: str) -> TranscriptResult:
        self.calls += 1
        if self.fail:
            raise RuntimeError("speech provider unavailable")
        return TranscriptResult(text=self.text)


def test_authenticated_user_can_request_a_private_audio_upload_target(
    auth_runtime: tuple[TestClient, sessionmaker[Session]],
) -> None:
    client, _session_factory = auth_runtime
    alice = register(client, "alice@example.com")
    storage = FakeAudioStorage()
    client.app.state.private_audio_storage = storage

    created = client.post(
        "/api/v1/private-vents/audio/uploads",
        headers=headers(alice),
        json={"content_type": "audio/m4a", "size_bytes": 1_024_000},
    )

    assert created.status_code == 201
    payload = created.json()
    assert payload["method"] == "PUT"
    assert payload["headers"] == {"Content-Type": "audio/m4a"}
    assert payload["upload_url"].startswith("https://private-storage.example/")
    assert payload["attempt_id"]
    expires_at = datetime.fromisoformat(payload["expires_at"].replace("Z", "+00:00"))
    assert expires_at > datetime.now(expires_at.tzinfo)
    assert len(storage.created) == 1
    assert storage.created[0]["content_type"] == "audio/m4a"
    assert storage.created[0]["size_bytes"] == 1_024_000
    assert alice["user"]["id"] in storage.created[0]["object_key"]


def test_successful_transcription_deletes_audio_and_returns_the_private_reflection(
    auth_runtime: tuple[TestClient, sessionmaker[Session]],
) -> None:
    client, session_factory = auth_runtime
    alice = register(client, "alice@example.com")
    storage = FakeAudioStorage()
    speech = FakeSpeechToTextProvider("这是从语音得到的私密转写。")
    client.app.state.private_audio_storage = storage
    client.app.state.speech_to_text_provider = speech

    target = client.post(
        "/api/v1/private-vents/audio/uploads",
        headers=headers(alice),
        json={"content_type": "audio/m4a", "size_bytes": 4096},
    ).json()
    object_key = storage.created[0]["object_key"]
    storage.objects[object_key] = b"private audio bytes"

    transcribed = client.post(
        f"/api/v1/private-vents/audio/{target['attempt_id']}/transcribe",
        headers=headers(alice),
    )

    assert transcribed.status_code == 200
    reflection = transcribed.json()
    assert reflection["input_mode"] == "audio"
    assert reflection["transcript"] == "这是从语音得到的私密转写。"
    assert reflection["source_text"] == reflection["transcript"]
    assert reflection["analysis"]["surface_emotion"]
    assert len(set(reflection["drafts"].values())) == 3
    assert object_key in storage.deleted
    assert object_key not in storage.objects
    assert speech.calls == [(b"private audio bytes", "audio/m4a")]
    with session_factory() as session:
        assert session.scalar(select(func.count()).select_from(PrivateVentSession)) == 1
        assert session.scalar(select(func.count()).select_from(Message)) == 0

    replay = client.post(
        f"/api/v1/private-vents/audio/{target['attempt_id']}/transcribe",
        headers=headers(alice),
    )
    assert replay.status_code == 200
    assert replay.json()["id"] == reflection["id"]
    assert len(speech.calls) == 1
    assert storage.deleted.count(object_key) == 1


def test_rejects_unsupported_or_oversized_audio_before_storage(
    auth_runtime: tuple[TestClient, sessionmaker[Session]],
) -> None:
    client, _session_factory = auth_runtime
    alice = register(client, "alice@example.com")
    storage = FakeAudioStorage()
    client.app.state.private_audio_storage = storage

    unsupported = client.post(
        "/api/v1/private-vents/audio/uploads",
        headers=headers(alice),
        json={"content_type": "audio/flac", "size_bytes": 1024},
    )
    oversized = client.post(
        "/api/v1/private-vents/audio/uploads",
        headers=headers(alice),
        json={"content_type": "audio/m4a", "size_bytes": 21 * 1024 * 1024},
    )

    assert unsupported.status_code == 422
    assert oversized.status_code == 422
    assert storage.created == []


def test_failed_transcription_can_retry_within_the_bounded_window(
    auth_runtime: tuple[TestClient, sessionmaker[Session]],
) -> None:
    client, session_factory = auth_runtime
    alice = register(client, "alice@example.com")
    bob = register(client, "bob@example.com")
    storage = FakeAudioStorage()
    speech = RetrySpeechToTextProvider("第二次成功得到的转写。")
    client.app.state.private_audio_storage = storage
    client.app.state.speech_to_text_provider = speech
    target = client.post(
        "/api/v1/private-vents/audio/uploads",
        headers=headers(alice),
        json={"content_type": "audio/m4a", "size_bytes": 4096},
    ).json()
    object_key = storage.created[0]["object_key"]
    storage.objects[object_key] = b"retryable private audio"
    transcribe_path = f"/api/v1/private-vents/audio/{target['attempt_id']}/transcribe"

    outsider = client.post(transcribe_path, headers=headers(bob))
    failed = client.post(transcribe_path, headers=headers(alice))

    assert outsider.status_code == 404
    assert outsider.json()["error"]["code"] == "private_vent_audio_not_found"
    assert failed.status_code == 502
    assert failed.json()["error"]["code"] == "transcription_failed"
    assert object_key in storage.objects
    assert "upload_url" not in failed.text
    with session_factory() as session:
        attempt = session.get(PrivateVentAudioAttempt, target["attempt_id"])
        assert attempt is not None
        assert attempt.state == "failed"
        assert attempt.retry_expires_at is not None
        retry_deadline = attempt.retry_expires_at.replace(tzinfo=UTC)
        assert timedelta(minutes=59) < retry_deadline - datetime.now(UTC)

    speech.fail = False
    retried = client.post(transcribe_path, headers=headers(alice))
    assert retried.status_code == 200
    assert retried.json()["transcript"] == "第二次成功得到的转写。"
    assert object_key not in storage.objects
