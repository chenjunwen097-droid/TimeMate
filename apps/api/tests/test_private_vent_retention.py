"""私密倾诉接口已下线；旧数据仍靠 retention 在 30 天过期后被删。

这里直接造模型行验证清理逻辑，不再经过已删除的 HTTP 接口。
"""

from datetime import UTC, datetime, timedelta
from uuid import uuid4

from app.models import PrivateVentAudioAttempt, PrivateVentSession, User
from app.private_vent.retention import cleanup_private_vent_data
from sqlalchemy import select
from sqlalchemy.orm import Session, sessionmaker


class RecordingStorage:
    def __init__(self) -> None:
        self.deleted: list[str] = []

    def delete(self, object_key: str) -> None:
        self.deleted.append(object_key)


def _make_user(session: Session) -> User:
    user = User(
        id=str(uuid4()),
        email=f"{uuid4().hex}@example.com",
        nickname="旧数据主人",
        password_hash="x",
    )
    session.add(user)
    session.flush()
    return user


def _make_reflection(
    session: Session, user_id: str, *, expires_at: datetime
) -> PrivateVentSession:
    reflection = PrivateVentSession(
        id=str(uuid4()),
        user_id=user_id,
        source_text="旧倾诉原文",
        input_mode="text",
        transcript=None,
        surface_emotion="x",
        triggering_event="x",
        possible_need="x",
        desired_response="x",
        draft_emotion_only="x",
        draft_need_minimal="x",
        draft_original="x",
        expires_at=expires_at,
    )
    session.add(reflection)
    session.flush()
    return reflection


def test_expired_reflection_is_deleted_while_active_reflection_remains(
    auth_runtime: tuple[object, sessionmaker[Session]],
) -> None:
    _client, session_factory = auth_runtime
    now = datetime.now(UTC)
    with session_factory() as session:
        user = _make_user(session)
        expired = _make_reflection(
            session, user.id, expires_at=now - timedelta(seconds=1)
        )
        active = _make_reflection(
            session, user.id, expires_at=now + timedelta(days=30)
        )
        expired_id, active_id = expired.id, active.id
        session.commit()

    report = cleanup_private_vent_data(
        session_factory=session_factory,
        storage=RecordingStorage(),
        now=now,
    )

    assert report.reflections_deleted == 1
    with session_factory() as session:
        remaining = session.scalars(select(PrivateVentSession)).all()
        assert [item.id for item in remaining] == [active_id]
        assert session.get(PrivateVentSession, expired_id) is None

    replay = cleanup_private_vent_data(
        session_factory=session_factory,
        storage=RecordingStorage(),
        now=now,
    )
    assert replay.reflections_deleted == 0
    assert replay.audio_attempts_deleted == 0


def test_failed_audio_is_removed_after_retry_window(
    auth_runtime: tuple[object, sessionmaker[Session]],
) -> None:
    _client, session_factory = auth_runtime
    now = datetime.now(UTC)
    object_key = "private-vent-audio/legacy/attempt.m4a"
    with session_factory() as session:
        user = _make_user(session)
        attempt = PrivateVentAudioAttempt(
            id=str(uuid4()),
            user_id=user.id,
            object_key=object_key,
            content_type="audio/m4a",
            size_bytes=1024,
            state="failed",
            upload_expires_at=now + timedelta(minutes=10),
            retry_expires_at=now + timedelta(hours=1),
            transcript=None,
        )
        session.add(attempt)
        session.commit()
        attempt_id = attempt.id

    storage = RecordingStorage()
    within_retry = cleanup_private_vent_data(
        session_factory=session_factory,
        storage=storage,
        now=now + timedelta(minutes=30),
    )
    assert within_retry.audio_attempts_deleted == 0
    assert storage.deleted == []

    report = cleanup_private_vent_data(
        session_factory=session_factory,
        storage=storage,
        now=now + timedelta(hours=2),
    )
    assert report.audio_attempts_deleted == 1
    assert storage.deleted == [object_key]
    with session_factory() as session:
        assert session.get(PrivateVentAudioAttempt, attempt_id) is None
