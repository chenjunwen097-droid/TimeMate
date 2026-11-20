from app.providers.speech_to_text import TranscriptResult
from app.storage.private_audio import PresignedUpload
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session, sessionmaker


class FakeAudioStorage:
    def __init__(self) -> None:
        self.objects: dict[str, bytes] = {}
        self.deleted: list[str] = []

    def create_upload_target(
        self,
        *,
        object_key: str,
        content_type: str,
        size_bytes: int,
        expires_at,
    ) -> PresignedUpload:
        return PresignedUpload(
            url=f"http://audio.test/upload/{object_key}",
            headers={"Content-Type": content_type},
        )

    def object_exists(self, object_key: str) -> bool:
        return True

    def download(self, object_key: str) -> bytes:
        return b"recorded voice"

    def delete(self, object_key: str) -> None:
        self.deleted.append(object_key)


class FakeSpeechToText:
    def transcribe(self, audio: bytes, content_type: str) -> TranscriptResult:
        assert audio == b"recorded voice"
        assert content_type == "audio/m4a"
        return TranscriptResult(text="这是只用于情感胶囊的语音转写。")


def register(client: TestClient, email: str) -> dict:
    response = client.post(
        "/api/v1/auth/register",
        json={"email": email, "password": "correct horse battery staple"},
    )
    assert response.status_code == 201
    return response.json()


def headers(tokens: dict) -> dict[str, str]:
    return {"Authorization": f"Bearer {tokens['access_token']}"}


def test_speech_to_text_returns_transcript_without_creating_private_vent(
    auth_runtime: tuple[TestClient, sessionmaker[Session]],
) -> None:
    client, _session_factory = auth_runtime
    storage = FakeAudioStorage()
    client.app.state.private_audio_storage = storage
    client.app.state.speech_to_text_provider = FakeSpeechToText()
    user = register(client, "alice@example.com")

    upload = client.post(
        "/api/v1/speech-to-text/uploads",
        headers=headers(user),
        json={"content_type": "audio/m4a", "size_bytes": 4096},
    )
    assert upload.status_code == 201

    transcript = client.post(
        f"/api/v1/speech-to-text/{upload.json()['attempt_id']}/transcribe",
        headers=headers(user),
    )

    assert transcript.status_code == 200
    assert transcript.json() == {"transcript": "这是只用于情感胶囊的语音转写。"}
    assert storage.deleted
