import json
import os
import re
import shutil
import subprocess
import tempfile
from collections.abc import Callable
from pathlib import Path
from typing import Protocol
from urllib.request import Request, urlopen
from uuid import uuid4

from pydantic import BaseModel, ConfigDict, Field

VALID_VOCAL_EMOTIONS: frozenset[str] = frozenset(
    {"happy", "sad", "angry", "neutral", "fearful", "disgusted", "surprised"}
)
_SENSEVOICE_TAG_RE = re.compile(r"<\|([^|]+)\|>")


def parse_sensevoice_output(
    raw_text: str,
    explicit_emotion: str | None = None,
) -> tuple[str, str | None]:
    """Strip SenseVoice control tokens and extract an optional normalized vocal emotion."""
    detected: str | None = None
    for match in _SENSEVOICE_TAG_RE.finditer(raw_text):
        token = match.group(1).strip().lower()
        if token in VALID_VOCAL_EMOTIONS:
            detected = token
    if explicit_emotion:
        normalized = explicit_emotion.strip().lower()
        if normalized in VALID_VOCAL_EMOTIONS:
            detected = normalized
    cleaned = _SENSEVOICE_TAG_RE.sub("", raw_text).strip()
    return cleaned, detected


class TranscriptResult(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)

    text: str = Field(min_length=1, max_length=10000)
    vocal_emotion: str | None = Field(default=None, max_length=24)


class SpeechToTextProvider(Protocol):
    def transcribe(self, audio: bytes, content_type: str) -> TranscriptResult: ...


Transport = Callable[[Request, float], bytes]



class UnavailableSpeechToTextProvider:
    def transcribe(self, _audio: bytes, _content_type: str) -> TranscriptResult:
        raise RuntimeError("Speech-to-text service is not configured")


class FunAsrSpeechToTextProvider:
    def __init__(
        self,
        *,
        base_url: str,
        model: str = "sensevoice",
        language: str = "zh",
        timeout_seconds: float = 90,
        api_key: str | None = None,
        transport: Transport | None = None,
    ) -> None:
        self.endpoint = f"{base_url.rstrip('/')}/v1/audio/transcriptions"
        self.model = model
        self.language = language
        self.timeout_seconds = timeout_seconds
        self.api_key = api_key
        self._uses_default_transport = transport is None
        self.transport = transport or self._default_transport

    def transcribe(self, audio: bytes, content_type: str) -> TranscriptResult:
        if self._uses_default_transport:
            audio, content_type = _normalize_audio_for_funasr(audio, content_type)
        boundary = f"timemate-{uuid4().hex}"
        body = _multipart_body(
            boundary=boundary,
            audio=audio,
            content_type=content_type,
            model=self.model,
            language=self.language,
        )
        headers = {"Content-Type": f"multipart/form-data; boundary={boundary}"}
        if self.api_key:
            headers["Authorization"] = f"Bearer {self.api_key}"
        request = Request(self.endpoint, data=body, headers=headers, method="POST")
        raw = self.transport(request, self.timeout_seconds)
        try:
            payload = json.loads(raw)
        except (UnicodeDecodeError, json.JSONDecodeError) as exception:
            raise ValueError("Speech-to-text service returned invalid JSON") from exception
        text = payload.get("text") if isinstance(payload, dict) else None
        raw_emotion = payload.get("emotion") if isinstance(payload, dict) else None
        explicit_emotion = raw_emotion if isinstance(raw_emotion, str) else None
        if not isinstance(text, str) or not text.strip():
            raise ValueError("Speech-to-text service returned an empty transcript")
        cleaned_text, vocal_emotion = parse_sensevoice_output(text, explicit_emotion)
        if not cleaned_text:
            raise ValueError("Speech-to-text service returned an empty transcript")
        return TranscriptResult(text=cleaned_text, vocal_emotion=vocal_emotion)

    @staticmethod
    def _default_transport(request: Request, timeout: float) -> bytes:
        with urlopen(request, timeout=timeout) as response:
            return response.read()


def create_speech_to_text_provider(
    *,
    base_url: str,
    model: str,
    language: str,
    timeout_seconds: float,
    api_key: str | None,
) -> SpeechToTextProvider:
    if not base_url.strip():
        return UnavailableSpeechToTextProvider()
    return FunAsrSpeechToTextProvider(
        base_url=base_url,
        model=model,
        language=language,
        timeout_seconds=timeout_seconds,
        api_key=api_key,
    )


def _audio_extension(content_type: str) -> str:
    return {
        "audio/m4a": "m4a",
        "audio/mp4": "m4a",
        "audio/aac": "aac",
        "audio/mpeg": "mp3",
        "audio/wav": "wav",
        "audio/x-wav": "wav",
        "audio/webm": "webm",
    }.get(content_type, "audio")


def _find_ffmpeg() -> str | None:
    if detected := shutil.which("ffmpeg"):
        return detected
    local_app_data = os.environ.get("LOCALAPPDATA")
    if local_app_data:
        packages = Path(local_app_data) / "Microsoft" / "WinGet" / "Packages"
        if packages.is_dir():
            for candidate in packages.glob("Gyan.FFmpeg*/**/bin/ffmpeg.exe"):
                if candidate.is_file():
                    return str(candidate)
    for fallback in (Path("C:/ffmpeg/bin/ffmpeg.exe"), Path("/usr/bin/ffmpeg")):
        if fallback.is_file():
            return str(fallback)
    return None


def _normalize_audio_for_funasr(audio: bytes, content_type: str) -> tuple[bytes, str]:
    # FunASR GGUF binaries decode wav/mp3/flac natively; mobile recorders emit m4a/webm.
    if audio.startswith(b"RIFF") or content_type in {"audio/wav", "audio/x-wav"}:
        return audio, "audio/wav"
    ffmpeg = _find_ffmpeg()
    if not ffmpeg:
        return audio, content_type
    suffix = f".{_audio_extension(content_type)}"
    with tempfile.TemporaryDirectory(prefix="timemate-stt-") as work_dir:
        input_path = Path(work_dir) / f"input{suffix}"
        output_path = Path(work_dir) / "normalized.wav"
        input_path.write_bytes(audio)
        subprocess.run(
            [
                ffmpeg,
                "-y",
                "-i",
                str(input_path),
                "-ar",
                "16000",
                "-ac",
                "1",
                "-c:a",
                "pcm_s16le",
                str(output_path),
            ],
            check=True,
            capture_output=True,
            timeout=30,
        )
        return output_path.read_bytes(), "audio/wav"


def _multipart_body(
    *,
    boundary: str,
    audio: bytes,
    content_type: str,
    model: str,
    language: str,
) -> bytes:
    extension = _audio_extension(content_type)
    parts = [
        _form_field(boundary, "model", model),
        _form_field(boundary, "language", language),
        _form_field(boundary, "response_format", "json"),
        (
            f"--{boundary}\r\n"
            f'Content-Disposition: form-data; name="file"; filename="recording.{extension}"\r\n'
            f"Content-Type: {content_type}\r\n\r\n"
        ).encode()
        + audio
        + b"\r\n",
        f"--{boundary}--\r\n".encode(),
    ]
    return b"".join(parts)


def _form_field(boundary: str, name: str, value: str) -> bytes:
    return (
        f'--{boundary}\r\nContent-Disposition: form-data; name="{name}"\r\n\r\n{value}\r\n'
    ).encode()
