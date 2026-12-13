from __future__ import annotations

import json
from datetime import UTC, datetime, timedelta

from app.ai.consolidation import compute_shard_slot, run_staggered_consolidation
from app.ai.context import build_messages
from app.models import AssistantEpisode, AssistantMessage, Couple, CoupleMember, Message, User
from app.providers.speech_to_text import (
    FunAsrSpeechToTextProvider,
    TranscriptResult,
    parse_sensevoice_output,
)


def test_parse_sensevoice_output_strips_tokens_and_extracts_emotion():
    text, emotion = parse_sensevoice_output("<|zh|><|ANGRY|><|Speech|><|withitn|>我有点委屈")
    assert text == "我有点委屈"
    assert emotion == "angry"

    plain_text, none_emotion = parse_sensevoice_output("今天天气不错")
    assert plain_text == "今天天气不错"
    assert none_emotion is None


def test_funasr_provider_returns_clean_transcript_and_vocal_emotion():
    def fake_transport(_req, _timeout):
        return json.dumps({"text": "<|zh|><|SAD|><|Speech|>好想你啊"}).encode("utf-8")

    provider = FunAsrSpeechToTextProvider(
        base_url="http://funasr.local",
        transport=fake_transport,
    )
    result = provider.transcribe(b"RIFFfakewav", "audio/wav")
    assert result.text == "好想你啊"
    assert result.vocal_emotion == "sad"


def test_context_injects_implicit_vocal_emotion_without_exposing_to_user():
    msgs = build_messages(
        "mamai-chat",
        user_input="我今天有点累",
        vocal_emotion="sad",
    )
    system_texts = "\n".join(m["content"] for m in msgs if m["role"] == "system")
    assert "隐式声学语气参考" in system_texts
    assert "低落、委屈或有些难过" in system_texts

    msgs_without = build_messages("mamai-chat", user_input="我今天有点累", vocal_emotion=None)
    system_texts_without = "\n".join(m["content"] for m in msgs_without if m["role"] == "system")
    assert "隐式声学语气参考" not in system_texts_without


def test_preferences_toggle_and_non_blocking_vocal_emotion_routing(auth_runtime):
    client, _session_factory = auth_runtime
    reg = client.post(
        "/api/v1/auth/register",
        json={
            "email": "pref-user@example.com",
            "password": "Password12345",
            "nickname": "阿宁",
        },
    )
    assert reg.status_code == 201
    token = reg.json()["access_token"]
    headers = {"Authorization": f"Bearer {token}"}

    # Default is enabled
    res = client.get("/api/v1/mamai/preferences", headers=headers)
    assert res.status_code == 200
    assert res.json() == {"vocal_emotion_enabled": True}

    # Disable vocal emotion perception
    res_put = client.put(
        "/api/v1/mamai/preferences",
        headers=headers,
        json={"vocal_emotion_enabled": False},
    )
    assert res_put.status_code == 200
    assert res_put.json() == {"vocal_emotion_enabled": False}

    # MaMai & Bilateral requests must still succeed with zero blocking/error when disabled
    res_msg = client.post(
        "/api/v1/mamai/messages",
        headers=headers,
        json={"content": "刚忙完想聊两句", "vocal_emotion": "angry"},
    )
    assert res_msg.status_code == 200

    res_bi = client.post(
        "/api/v1/mamai/bilateral-translate",
        headers=headers,
        json={"content": "你今天怎么这么晚回我", "vocal_emotion": "sad"},
    )
    assert res_bi.status_code == 200
    assert res_bi.json()["gentle_draft"]


class _StubSpeechProvider:
    def transcribe(self, _audio: bytes, _content_type: str) -> TranscriptResult:
        return TranscriptResult(text="晚安，早点休息", vocal_emotion="happy")


def test_staggered_consolidation_sharding_and_adr0001_consent_boundary(auth_runtime):
    now = datetime.now(UTC)
    _client, session_factory = auth_runtime

    with session_factory() as session:
        u1 = User(email="u1@example.com", nickname="甲", password_hash="x")
        u2 = User(email="u2@example.com", nickname="乙", password_hash="x")
        u3 = User(email="u3@example.com", nickname="丙", password_hash="x")
        u4 = User(email="u4@example.com", nickname="丁", password_hash="x")
        session.add_all([u1, u2, u3, u4])
        session.flush()

        # Authorized couple (both consented)
        authorized_couple = Couple()
        session.add(authorized_couple)
        session.flush()
        session.add_all(
            [
                CoupleMember(
                    user_id=u1.id,
                    couple_id=authorized_couple.id,
                    monitoring_consent_at=now - timedelta(hours=2),
                ),
                CoupleMember(
                    user_id=u2.id,
                    couple_id=authorized_couple.id,
                    monitoring_consent_at=now - timedelta(hours=1),
                ),
            ]
        )

        # Unconsented couple (only 1 partner consented)
        unconsented_couple = Couple()
        session.add(unconsented_couple)
        session.flush()
        session.add_all(
            [
                CoupleMember(
                    user_id=u3.id,
                    couple_id=unconsented_couple.id,
                    monitoring_consent_at=now - timedelta(hours=2),
                ),
                CoupleMember(
                    user_id=u4.id,
                    couple_id=unconsented_couple.id,
                    monitoring_consent_at=None,
                ),
            ]
        )

        # Voice message after consent for authorized couple
        auth_voice = Message(
            couple_id=authorized_couple.id,
            sender_id=u1.id,
            content="[语音消息]",
            message_type="voice",
            idempotency_key="voice-auth-1",
            metadata_json=json.dumps(
                {
                    "object_key": f"shared-media/{authorized_couple.id}/auth-1.m4a",
                    "content_type": "audio/m4a",
                }
            ),
            created_at=now - timedelta(minutes=10),
        )
        # Voice message BEFORE consent (must NOT be retroactively analyzed)
        pre_consent_voice = Message(
            couple_id=authorized_couple.id,
            sender_id=u1.id,
            content="[语音消息]",
            message_type="voice",
            idempotency_key="voice-pre-1",
            metadata_json=json.dumps(
                {
                    "object_key": f"shared-media/{authorized_couple.id}/pre-1.m4a",
                    "content_type": "audio/m4a",
                }
            ),
            created_at=now - timedelta(hours=3),
        )
        # Voice message in unconsented couple (must NOT be analyzed)
        unconsented_voice = Message(
            couple_id=unconsented_couple.id,
            sender_id=u3.id,
            content="[语音消息]",
            message_type="voice",
            idempotency_key="voice-un-1",
            metadata_json=json.dumps(
                {
                    "object_key": f"shared-media/{unconsented_couple.id}/un-1.m4a",
                    "content_type": "audio/m4a",
                }
            ),
            created_at=now - timedelta(minutes=5),
        )
        session.add_all([auth_voice, pre_consent_voice, unconsented_voice])

        # Private MaMai message for u1 (L2)
        ep = AssistantEpisode(user_id=u1.id, status="active")
        session.add(ep)
        session.flush()
        session.add(
            AssistantMessage(
                user_id=u1.id,
                episode_id=ep.id,
                role="user",
                content="我难受时只想先抱抱，不要讲道理",
                created_at=now - timedelta(minutes=15),
            )
        )
        session.commit()

        auth_couple_slot = compute_shard_slot(authorized_couple.id, 24)
        u1_slot = compute_shard_slot(u1.id, 24)
        unconsented_slot = compute_shard_slot(unconsented_couple.id, 24)
        auth_voice_id = auth_voice.id
        pre_consent_voice_id = pre_consent_voice.id
        unconsented_voice_id = unconsented_voice.id

    with session_factory() as session:
        # Run authorized couple's slot
        report_c = run_staggered_consolidation(
            session,
            slot=auth_couple_slot,
            total_slots=24,
            media_reader=lambda _key: b"RIFFfakewav",
            speech_provider=_StubSpeechProvider(),
            now=now,
        )
        assert report_c.couples_scanned == 1
        assert report_c.authorized_voices_analyzed == 1

        # Run unconsented couple's slot: must scan 0 authorized couples
        if unconsented_slot != auth_couple_slot:
            report_un = run_staggered_consolidation(
                session,
                slot=unconsented_slot,
                total_slots=24,
                media_reader=lambda _key: b"RIFFfakewav",
                speech_provider=_StubSpeechProvider(),
                now=now,
            )
            assert report_un.authorized_voices_analyzed == 0

        # Run u1's slot for L2
        report_u1 = run_staggered_consolidation(
            session,
            slot=u1_slot,
            total_slots=24,
            media_reader=lambda _key: b"RIFFfakewav",
            speech_provider=_StubSpeechProvider(),
            now=now,
        )
        assert report_u1.users_scanned >= 1
        assert report_u1.l2_memories_updated >= 1

        assert session.get(Message, auth_voice_id).message_metadata.get("vocal_emotion") == "happy"
        assert (
            session.get(Message, pre_consent_voice_id).message_metadata.get("vocal_emotion") is None
        )
        assert (
            session.get(Message, unconsented_voice_id).message_metadata.get("vocal_emotion") is None
        )
