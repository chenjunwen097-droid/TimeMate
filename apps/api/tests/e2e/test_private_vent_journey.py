import json
from datetime import UTC, datetime, timedelta

from app.db import Base
from app.models import (
    Message,
    PrivateVentSession,
    RelationshipEvaluation,
    UnderstandingFeedback,
)
from app.private_vent.retention import cleanup_private_vent_data
from app.providers.speech_to_text import TranscriptResult
from fastapi.testclient import TestClient
from sqlalchemy import func, select
from sqlalchemy.orm import Session, sessionmaker

PRIVATE_TEXT = "PRIVATE_TEXT_SENTINEL：我今天其实很失落，也有一点想你。"
PRIVATE_TRANSCRIPT = "PRIVATE_VOICE_SENTINEL：我需要一个大概的回复时间。"
PUBLIC_REPLY = "PUBLIC_REPLY_SENTINEL：谢谢你告诉我，等你方便时我们再聊。"


class JourneyStorage:
    def __init__(self) -> None:
        self.created: list[dict] = []
        self.objects: dict[str, bytes] = {}
        self.deleted: list[str] = []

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
        self.deleted.append(object_key)
        self.objects.pop(object_key, None)


class JourneySpeech:
    def __init__(self) -> None:
        self.calls: list[tuple[bytes, str]] = []

    def transcribe(self, audio: bytes, content_type: str) -> TranscriptResult:
        self.calls.append((audio, content_type))
        return TranscriptResult(text=PRIVATE_TRANSCRIPT)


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


def pending_events(websocket) -> list[dict]:
    websocket.send_text("ping")
    events: list[dict] = []
    while True:
        event = websocket.receive_json()
        if event == {"type": "pong"}:
            return events
        events.append(event)


def test_two_user_journey_enforces_private_vent_and_communication_boundaries(
    auth_runtime: tuple[TestClient, sessionmaker[Session]],
) -> None:
    client, session_factory = auth_runtime
    alice = register(client, "alice@example.com")
    bob = register(client, "bob@example.com")
    couple = pair_users(client, alice, bob)
    now = datetime(2026, 11, 15, 10, 0, tzinfo=UTC)
    client.app.state.partner_status_clock = lambda: now
    storage = JourneyStorage()
    speech = JourneySpeech()
    client.app.state.private_audio_storage = storage
    client.app.state.speech_to_text_provider = speech
    received = send_message(
        client,
        bob,
        "我今天有点累，晚一点再聊。",
        "journey-received-message",
    )
    live_path = f"/api/v1/messages/live/{couple['id']}"

    with client.websocket_connect(live_path, headers=headers(bob)) as bob_live:
        text_reflection_response = client.post(
            "/api/v1/private-vents",
            headers=headers(alice),
            json={"text": PRIVATE_TEXT},
        )
        assert text_reflection_response.status_code == 201
        text_reflection = text_reflection_response.json()

        upload = client.post(
            "/api/v1/private-vents/audio/uploads",
            headers=headers(alice),
            json={"content_type": "audio/m4a", "size_bytes": 4096},
        )
        assert upload.status_code == 201
        object_key = storage.created[0]["object_key"]
        storage.objects[object_key] = b"PRIVATE_AUDIO_BYTES_SENTINEL"
        voice_reflection_response = client.post(
            f"/api/v1/private-vents/audio/{upload.json()['attempt_id']}/transcribe",
            headers=headers(alice),
        )
        assert voice_reflection_response.status_code == 200
        voice_reflection = voice_reflection_response.json()
        assert object_key not in storage.objects
        assert speech.calls == [(b"PRIVATE_AUDIO_BYTES_SENTINEL", "audio/m4a")]

        guidance = client.post(
            f"/api/v1/messages/{received['id']}/response-guidance",
            headers=headers(alice),
        )
        assert guidance.status_code == 200
        checked = client.post(
            f"/api/v1/messages/{received['id']}/response-guidance/check",
            headers=headers(alice),
            json={
                "draft": (
                    "听起来你今天很累。我不确定你更想独处还是被陪伴；等你方便时告诉我，好吗？"
                )
            },
        )
        assert checked.status_code == 200

        status = client.put(
            "/api/v1/partner-status",
            headers=headers(alice),
            json={"kind": "unavailable"},
        )
        assert status.status_code == 200
        feedback = client.put(
            f"/api/v1/messages/{received['id']}/understanding-feedback",
            headers=headers(alice),
            json={"state": "need_clarification"},
        )
        assert feedback.status_code == 200

        private_events = pending_events(bob_live)
        assert private_events == []

        shared_messages = client.get("/api/v1/messages", headers=headers(bob))
        assert shared_messages.status_code == 200
        assert PRIVATE_TEXT not in shared_messages.text
        assert PRIVATE_TRANSCRIPT not in shared_messages.text

        sender_message = client.get(
            f"/api/v1/messages/{received['id']}",
            headers=headers(bob),
        )
        assert sender_message.json()["understanding_feedback"]["state"] == ("need_clarification")

        statuses = client.get("/api/v1/partner-status", headers=headers(bob))
        assert statuses.status_code == 200
        assert statuses.json()["partner"]["kind"] == "unavailable"
        assert PRIVATE_TEXT not in statuses.text
        assert PRIVATE_TRANSCRIPT not in statuses.text

        now = now + timedelta(hours=8)
        expired_status = client.get(
            "/api/v1/partner-status",
            headers=headers(bob),
        )
        assert expired_status.json()["partner"] is None
        assert pending_events(bob_live) == []

        sent_public = send_message(
            client,
            alice,
            PUBLIC_REPLY,
            "journey-public-reply",
        )
        committed_events = pending_events(bob_live)
        assert [event["type"] for event in committed_events] == ["message.new"]
        assert committed_events[0]["data"]["id"] == sent_public["id"]
        assert committed_events[0]["data"]["content"] == PUBLIC_REPLY
        assert PRIVATE_TEXT not in json.dumps(committed_events, ensure_ascii=False)
        assert PRIVATE_TRANSCRIPT not in json.dumps(committed_events, ensure_ascii=False)

    cleanup_time = max(
        datetime.fromisoformat(text_reflection["expires_at"].replace("Z", "+00:00")),
        datetime.fromisoformat(voice_reflection["expires_at"].replace("Z", "+00:00")),
    ) + timedelta(seconds=1)
    report = cleanup_private_vent_data(
        session_factory=session_factory,
        storage=storage,
        now=cleanup_time,
    )

    assert report.reflections_deleted == 2
    assert report.audio_attempts_deleted == 1
    assert (
        client.get(
            f"/api/v1/private-vents/{text_reflection['id']}",
            headers=headers(alice),
        ).status_code
        == 404
    )
    assert (
        client.get(
            f"/api/v1/private-vents/{voice_reflection['id']}",
            headers=headers(alice),
        ).status_code
        == 404
    )
    surviving = client.get(
        f"/api/v1/messages/{sent_public['id']}",
        headers=headers(bob),
    )
    assert surviving.status_code == 200
    assert surviving.json()["content"] == PUBLIC_REPLY

    with session_factory() as session:
        assert session.scalar(select(func.count()).select_from(Message)) == 2
        assert session.scalar(select(func.count()).select_from(PrivateVentSession)) == 0
        assert session.scalar(select(func.count()).select_from(UnderstandingFeedback)) == 1
        assert session.scalar(select(func.count()).select_from(RelationshipEvaluation)) == 0

    openapi_paths = " ".join(client.get("/openapi.json").json()["paths"])
    forbidden_routes = (
        "safety",
        "emergency",
        "hotline",
        "grounding",
        "relationship-evaluation",
    )
    assert not any(marker in openapi_paths for marker in forbidden_routes)
    forbidden_tables = (
        "safety",
        "emergency",
    )
    assert not any(
        marker in table_name for table_name in Base.metadata.tables for marker in forbidden_tables
    )
