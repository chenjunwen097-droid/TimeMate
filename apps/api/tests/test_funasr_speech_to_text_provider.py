from pathlib import Path
from urllib.request import Request

import pytest
from app.providers.speech_to_text import (
    FunAsrSpeechToTextProvider,
    UnavailableSpeechToTextProvider,
    _normalize_audio_for_funasr,
)


def test_funasr_provider_posts_openai_compatible_multipart_request() -> None:
    captured: dict[str, object] = {}

    def transport(request: Request, timeout: float) -> bytes:
        captured["url"] = request.full_url
        captured["timeout"] = timeout
        captured["content_type"] = request.get_header("Content-type")
        captured["body"] = request.data
        return '{"text":"  我今天有点难过。 "}'.encode()

    provider = FunAsrSpeechToTextProvider(
        base_url="http://stt:8000",
        model="sensevoice",
        language="zh",
        timeout_seconds=45,
        transport=transport,
    )

    result = provider.transcribe(b"recorded voice", "audio/m4a")

    assert result.text == "我今天有点难过。"
    assert captured["url"] == "http://stt:8000/v1/audio/transcriptions"
    assert captured["timeout"] == 45
    assert str(captured["content_type"]).startswith("multipart/form-data; boundary=")
    body = captured["body"]
    assert isinstance(body, bytes)
    assert b'name="model"' in body
    assert b"sensevoice" in body
    assert b'name="language"' in body
    assert b"zh" in body
    assert b"recorded voice" in body


def test_funasr_provider_rejects_an_empty_transcript() -> None:
    provider = FunAsrSpeechToTextProvider(
        base_url="http://stt:8000",
        transport=lambda _request, _timeout: b'{"text":"   "}',
    )

    with pytest.raises(ValueError, match="empty transcript"):
        provider.transcribe(b"recorded voice", "audio/m4a")


def test_unavailable_provider_never_returns_a_simulated_transcript() -> None:
    with pytest.raises(RuntimeError, match="not configured"):
        UnavailableSpeechToTextProvider().transcribe(b"recorded voice", "audio/m4a")


def test_normalize_audio_for_funasr_transcodes_non_wav_with_ffmpeg(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr("app.providers.speech_to_text._find_ffmpeg", lambda: "ffmpeg")

    def fake_run(command: list[str], **_kwargs) -> None:
        Path(command[-1]).write_bytes(b"RIFFnormalized-wav")

    monkeypatch.setattr("app.providers.speech_to_text.subprocess.run", fake_run)

    audio, content_type = _normalize_audio_for_funasr(b"\x00\x00\x00ftypmp42", "audio/m4a")

    assert audio == b"RIFFnormalized-wav"
    assert content_type == "audio/wav"


def test_funasr_provider_strips_sensevoice_control_tags() -> None:
    provider = FunAsrSpeechToTextProvider(
        base_url="http://stt:8000",
        transport=lambda _r, _t: (
            '{"text":"<|zh|><|ANGRY|><|Speech|><|withitn|>我真的很生气，你能不能提前说一声？"}'
        ).encode(),
    )
    assert provider.transcribe(b"voice", "audio/m4a").text == "我真的很生气，你能不能提前说一声？"


def test_funasr_provider_preserves_multilingual_punctuation() -> None:
    provider = FunAsrSpeechToTextProvider(
        base_url="http://stt:8000",
        transport=lambda _r, _t: '{"text":"<|en|><|NEUTRAL|>I miss you, 真的。"}'.encode(),
    )
    assert provider.transcribe(b"voice", "audio/m4a").text == "I miss you, 真的。"


def test_funasr_provider_rejects_tags_only_transcript() -> None:
    provider = FunAsrSpeechToTextProvider(
        base_url="http://stt:8000",
        transport=lambda _r, _t: b'{"text":"<|zh|><|Speech|>"}',
    )
    with pytest.raises(ValueError, match="empty transcript"):
        provider.transcribe(b"voice", "audio/m4a")
