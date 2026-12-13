import json
from datetime import UTC, datetime, timedelta

import pytest
from app import models  # noqa: F401
from app.ai.consolidation import compute_shard_slot, run_staggered_consolidation
from app.db import Base
from app.models import Couple, CoupleMember, Message, RelationshipEvaluation, User
from app.providers.speech_to_text import TranscriptResult
from sqlalchemy import create_engine, select
from sqlalchemy.orm import sessionmaker

NOW = datetime(2026, 12, 11, 12, 0, tzinfo=UTC)
CONSENT = NOW - timedelta(days=2)


class StubSpeech:
    def transcribe(self, audio_bytes, content_type):
        return TranscriptResult(text="你好呀", vocal_emotion="happy")


@pytest.fixture
def env():
    engine = create_engine("sqlite+pysqlite:///:memory:")
    Base.metadata.create_all(engine)
    factory = sessionmaker(bind=engine, expire_on_commit=False)
    session = factory()
    session.add_all(
        [
            User(id="alice", email="a@example.com", nickname="A", password_hash="x"),
            User(id="bob", email="b@example.com", nickname="B", password_hash="x"),
            Couple(id="c1", created_at=CONSENT),
            CoupleMember(
                user_id="alice", couple_id="c1", joined_at=CONSENT, monitoring_consent_at=CONSENT
            ),
            CoupleMember(
                user_id="bob", couple_id="c1", joined_at=CONSENT, monitoring_consent_at=CONSENT
            ),
        ]
    )
    session.commit()
    yield session
    session.close()
    engine.dispose()


def voice(session, mid, when, checked=False):
    meta = {"object_key": f"shared-media/c1/voice/{mid}.m4a", "content_type": "audio/m4a"}
    if checked:
        meta["background_vocal_emotion_checked"] = True
        meta["vocal_emotion"] = "calm"
    session.add(
        Message(
            id=mid,
            couple_id="c1",
            sender_id="alice",
            content="[语音]",
            message_type="voice",
            metadata_json=json.dumps(meta, separators=(",", ":")),
            idempotency_key=f"k-{mid}",
            created_at=when,
        )
    )


def test_old_unchecked_voice_not_starved_by_checked_window(env):
    session = env
    voice(session, "old-unchecked", CONSENT + timedelta(hours=1))
    for i in range(35):
        voice(session, f"checked{i}", NOW - timedelta(minutes=35 - i), checked=True)
    session.commit()
    slot = compute_shard_slot("c1", 1)
    report = run_staggered_consolidation(
        session,
        slot=slot,
        total_slots=1,
        media_reader=lambda k: b"fake",
        speech_provider=StubSpeech(),
        now=NOW,
    )
    assert report.authorized_voices_analyzed == 1
    msg = session.get(Message, "old-unchecked")
    assert msg.message_metadata.get("vocal_emotion") == "happy"


def test_l3_summary_persisted(env):
    session = env
    voice(session, "v1", NOW - timedelta(minutes=5))
    session.commit()
    report = run_staggered_consolidation(
        session,
        slot=0,
        total_slots=1,
        media_reader=lambda k: b"fake",
        speech_provider=StubSpeech(),
        now=NOW,
    )
    assert report.l3_summaries_recorded == 1
    rows = session.scalars(select(RelationshipEvaluation)).all()
    assert len(rows) == 1
    assert "happy" in rows[0].rolling_summary or "happy" in str(rows[0].signals)
    assert rows[0].should_notify is False
