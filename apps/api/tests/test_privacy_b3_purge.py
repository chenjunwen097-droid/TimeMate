"""Ticket 04 (B3 + I2): unlink 30-day purge job and thorough vent deletion."""

from datetime import UTC, datetime, timedelta
from pathlib import Path

from app.couples.purge import purge_expired_couples
from app.models import (
    AssistantEpisode,
    ConflictAnalysis,
    Couple,
    CoupleRoomState,
    Diary,
    DollMissEvent,
    Message,
    PrivateVentAudioAttempt,
    PrivateVentSession,
    RelationshipEvaluation,
    RoomDarkroomPrint,
    StatusCard,
    User,
)
from fastapi.testclient import TestClient
from sqlalchemy import func, select
from sqlalchemy.orm import Session, sessionmaker


class _FakeObjectStorage:
    def __init__(self, objects: set[str]) -> None:
        self.objects = set(objects)
        self.fail_keys: set[str] = set()

    def list_object_keys(self, prefix: str) -> list[str]:
        return sorted(k for k in self.objects if k.startswith(prefix))

    def delete(self, object_key: str) -> None:
        if object_key in self.fail_keys:
            raise RuntimeError("storage unavailable")
        self.objects.discard(object_key)

    def create_download_url(self, *, object_key: str) -> str:
        return f"http://media.test/download/{object_key}"

    def object_exists(self, *, object_key: str) -> bool:
        return object_key in self.objects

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


def _count(session: Session, model) -> int:
    return int(session.scalar(select(func.count()).select_from(model)) or 0)


def test_unlink_retention_expiry_purges_db_and_objects_idempotently(
    auth_runtime: tuple[TestClient, sessionmaker[Session]],
) -> None:
    client, session_factory = auth_runtime
    alice = _register(client, "alice-b3@example.com")
    bob = _register(client, "bob-b3@example.com")
    couple_id = _pair(client, alice, bob)
    alice_id, bob_id = alice["user"]["id"], bob["user"]["id"]

    image_key = f"shared-media/{couple_id}/photo.jpg"
    orphan_key = f"shared-media/{couple_id}/orphan-upload.jpg"
    print_key = f"room-prints/{couple_id}/print.jpg"
    negative_key = "room-negatives/0123456789abcdef01234567.webp"
    other_key = "shared-media/other-couple/keep.jpg"
    storage = _FakeObjectStorage(
        {image_key, orphan_key, print_key, negative_key, other_key}
    )
    client.app.state.media_storage = storage

    sent = client.post(
        "/api/v1/messages",
        headers={**_headers(alice), "Idempotency-Key": "b3-image-00001"},
        json={
            "message_type": "image",
            "metadata": {"object_key": image_key, "content_type": "image/jpeg"},
        },
    )
    assert sent.status_code == 201
    card = client.post(
        "/api/v1/status-cards",
        headers=_headers(alice),
        json={
            "emotion": "calm",
            "note": "x",
            "has_photo": True,
            "photo_object_key": image_key,
        },
    )
    assert card.status_code == 201

    now = datetime.now(UTC)
    with session_factory() as session:
        session.add_all(
            [
                RoomDarkroomPrint(
                    couple_id=couple_id,
                    created_by_user_id=bob_id,
                    source_type="upload",
                    photo_object_key=print_key,
                    negative_object_key=negative_key,
                    captured_date="2026-12-13",
                ),
                CoupleRoomState(couple_id=couple_id),
                RelationshipEvaluation(
                    couple_id=couple_id,
                    state="warning",
                    rolling_summary="summary",
                    window_start_at=now,
                    window_end_at=now,
                    evaluated_at=now,
                    expires_at=now + timedelta(days=30),
                ),
                ConflictAnalysis(
                    couple_id=couple_id,
                    requester_user_id=alice_id,
                    expires_at=now + timedelta(days=30),
                ),
                DollMissEvent(sender_user_id=alice_id, couple_id=couple_id),
                AssistantEpisode(
                    user_id=alice_id, anchor_message_id=sent.json()["id"]
                ),
                Diary(user_id=alice_id, entry_date="2026-12-13", content="私人日记"),
                PrivateVentSession(
                    user_id=alice_id,
                    source_text="私密倾诉",
                    surface_emotion="x",
                    triggering_event="x",
                    possible_need="x",
                    desired_response="x",
                    draft_emotion_only="x",
                    draft_need_minimal="x",
                    draft_original="x",
                    expires_at=now + timedelta(days=30),
                ),
            ]
        )
        session.commit()

    unlinked = client.delete("/api/v1/couples/me", headers=_headers(alice))
    assert unlinked.status_code == 204

    # Not yet expired: purge is a no-op.
    early = purge_expired_couples(
        session_factory=session_factory, storage=storage, now=now
    )
    assert early.couples_purged == 0
    with session_factory() as session:
        assert session.get(Couple, couple_id) is not None

    # Simulate 31 days passing.
    later = now + timedelta(days=31)
    report = purge_expired_couples(
        session_factory=session_factory, storage=storage, now=later
    )
    assert report.couples_purged == 1
    assert report.object_delete_failures == 0
    assert storage.objects == {other_key}

    with session_factory() as session:
        assert session.get(Couple, couple_id) is None
        assert _count(session, Message) == 0
        assert _count(session, StatusCard) == 0
        assert _count(session, RoomDarkroomPrint) == 0
        assert _count(session, CoupleRoomState) == 0
        assert _count(session, RelationshipEvaluation) == 0
        assert _count(session, ConflictAnalysis) == 0
        assert _count(session, DollMissEvent) == 0
        # Personal data survives: users, diary, private vent, mamai episode
        # (anchor detached, not dangling).
        assert _count(session, User) == 2
        assert _count(session, Diary) == 1
        assert _count(session, PrivateVentSession) == 1
        episode = session.scalar(select(AssistantEpisode))
        assert episode is not None
        assert episode.anchor_message_id is None

    # Idempotent second run.
    again = purge_expired_couples(
        session_factory=session_factory, storage=storage, now=later
    )
    assert again.couples_purged == 0
    assert again.objects_deleted == 0


def test_purge_object_failure_keeps_couple_for_retry(
    auth_runtime: tuple[TestClient, sessionmaker[Session]],
) -> None:
    client, session_factory = auth_runtime
    alice = _register(client, "alice-b3f@example.com")
    bob = _register(client, "bob-b3f@example.com")
    couple_id = _pair(client, alice, bob)
    key = f"shared-media/{couple_id}/photo.jpg"
    storage = _FakeObjectStorage({key})
    storage.fail_keys = {key}
    client.app.state.media_storage = storage
    sent = client.post(
        "/api/v1/messages",
        headers={**_headers(alice), "Idempotency-Key": "b3-fail-000001"},
        json={
            "message_type": "image",
            "metadata": {"object_key": key, "content_type": "image/jpeg"},
        },
    )
    assert sent.status_code == 201
    assert client.delete("/api/v1/couples/me", headers=_headers(alice)).status_code == 204

    later = datetime.now(UTC) + timedelta(days=31)
    report = purge_expired_couples(
        session_factory=session_factory, storage=storage, now=later
    )
    assert report.couples_purged == 0
    assert report.object_delete_failures >= 1
    with session_factory() as session:
        assert session.get(Couple, couple_id) is not None
        assert _count(session, Message) == 1

    storage.fail_keys = set()
    retry = purge_expired_couples(
        session_factory=session_factory, storage=storage, now=later
    )
    assert retry.couples_purged == 1
    assert storage.objects == set()


def test_private_vent_delete_removes_attempt_transcript_and_audio(
    auth_runtime: tuple[TestClient, sessionmaker[Session]],
) -> None:
    client, session_factory = auth_runtime
    alice = _register(client, "alice-i2@example.com")
    alice_id = alice["user"]["id"]
    now = datetime.now(UTC)
    audio_key = f"private-vent-audio/{alice_id}/attempt-1.m4a"
    storage = _FakeObjectStorage({audio_key})
    client.app.state.private_audio_storage = storage

    with session_factory() as session:
        reflection = PrivateVentSession(
            user_id=alice_id,
            source_text="倾诉原文",
            input_mode="audio",
            transcript="倾诉原文",
            surface_emotion="x",
            triggering_event="x",
            possible_need="x",
            desired_response="x",
            draft_emotion_only="x",
            draft_need_minimal="x",
            draft_original="x",
            expires_at=now + timedelta(days=30),
        )
        session.add(reflection)
        session.flush()
        session.add(
            PrivateVentAudioAttempt(
                user_id=alice_id,
                object_key=audio_key,
                content_type="audio/m4a",
                size_bytes=10,
                state="succeeded",
                upload_expires_at=now + timedelta(minutes=10),
                transcript="倾诉原文",
                reflection_id=reflection.id,
            )
        )
        session.commit()
        reflection_id = reflection.id

    # Storage failure: nothing is deleted, user can retry.
    storage.fail_keys = {audio_key}
    failed = client.delete(
        f"/api/v1/private-vents/{reflection_id}", headers=_headers(alice)
    )
    assert failed.status_code == 502
    with session_factory() as session:
        assert _count(session, PrivateVentSession) == 1
        assert _count(session, PrivateVentAudioAttempt) == 1

    storage.fail_keys = set()
    deleted = client.delete(
        f"/api/v1/private-vents/{reflection_id}", headers=_headers(alice)
    )
    assert deleted.status_code == 204
    assert storage.objects == set()
    with session_factory() as session:
        assert _count(session, PrivateVentSession) == 0
        assert _count(session, PrivateVentAudioAttempt) == 0


def test_compose_prod_defines_periodic_jobs_service() -> None:
    compose = (
        Path(__file__).resolve().parents[3] / "compose.prod.yaml"
    ).read_text(encoding="utf-8")
    assert "\n  jobs:\n" in compose
    assert "app.jobs" in compose
    assert "--job" in compose
