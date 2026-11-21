from datetime import UTC, datetime, timedelta
from urllib.parse import parse_qs, urlsplit

import pytest
from app.settings import Settings
from app.storage.private_audio import S3PrivateAudioStorage
from app.storage.s3_clients import public_s3_endpoint
from app.storage.shared_media import S3SharedMediaStorage

INTERNAL_ENDPOINT = "http://minio:9000"
PUBLIC_ENDPOINT = "http://47.115.148.30:9000"


def build_settings(**overrides: object) -> Settings:
    values: dict[str, object] = {
        "s3_endpoint": INTERNAL_ENDPOINT,
        "s3_access_key": "test-access",
        "s3_secret_key": "test-secret",
        "s3_bucket": "timemate-private",
    }
    values.update(overrides)
    return Settings(_env_file=None, **values)


def origin(url: str) -> str:
    parts = urlsplit(url)
    return f"{parts.scheme}://{parts.netloc}"


def test_public_endpoint_is_read_from_environment(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("TIMEMATE_S3_PUBLIC_ENDPOINT", PUBLIC_ENDPOINT)

    settings = Settings(_env_file=None)

    assert settings.s3_public_endpoint == PUBLIC_ENDPOINT


@pytest.mark.parametrize("configured", [None, "", "   "])
def test_public_endpoint_falls_back_to_internal_endpoint(configured: str | None) -> None:
    settings = build_settings(s3_public_endpoint=configured)

    assert public_s3_endpoint(settings) == INTERNAL_ENDPOINT


def test_public_endpoint_strips_trailing_slash() -> None:
    settings = build_settings(s3_public_endpoint="https://media.example.com/")

    assert public_s3_endpoint(settings) == "https://media.example.com"


def test_shared_media_upload_url_targets_public_endpoint() -> None:
    storage = S3SharedMediaStorage(build_settings(s3_public_endpoint=PUBLIC_ENDPOINT))

    upload = storage.create_upload_target(
        object_key="couples/c1/media/photo.jpg",
        content_type="image/jpeg",
        size_bytes=1024,
    )

    parts = urlsplit(upload.url)
    query = parse_qs(parts.query)
    assert origin(upload.url) == PUBLIC_ENDPOINT
    assert parts.path == "/timemate-private/couples/c1/media/photo.jpg"
    assert upload.method == "PUT"
    assert upload.headers == {"Content-Type": "image/jpeg"}
    # The URL is signed for the public host, not rewritten after signing.
    assert "host" in query["X-Amz-SignedHeaders"][0].split(";")
    assert query["X-Amz-Signature"][0]


def test_shared_media_download_url_targets_public_endpoint() -> None:
    storage = S3SharedMediaStorage(build_settings(s3_public_endpoint=PUBLIC_ENDPOINT))

    url = storage.create_download_url(object_key="couples/c1/media/photo.jpg")

    assert origin(url) == PUBLIC_ENDPOINT
    assert "minio" not in url


def test_shared_media_urls_use_internal_endpoint_without_public_override() -> None:
    storage = S3SharedMediaStorage(build_settings())

    url = storage.create_download_url(object_key="couples/c1/media/photo.jpg")

    assert origin(url) == INTERNAL_ENDPOINT


def test_shared_media_supports_future_https_domain() -> None:
    storage = S3SharedMediaStorage(build_settings(s3_public_endpoint="https://media.example.com"))

    url = storage.create_download_url(object_key="couples/c1/media/photo.jpg")

    assert origin(url) == "https://media.example.com"


def test_private_audio_upload_url_targets_public_endpoint() -> None:
    storage = S3PrivateAudioStorage(build_settings(s3_public_endpoint=PUBLIC_ENDPOINT))

    upload = storage.create_upload_target(
        object_key="private-vent/u1/audio.m4a",
        content_type="audio/mp4",
        size_bytes=2048,
        expires_at=datetime.now(UTC) + timedelta(minutes=10),
    )

    assert origin(upload.url) == PUBLIC_ENDPOINT
    assert urlsplit(upload.url).path == "/timemate-private/private-vent/u1/audio.m4a"


def test_private_audio_server_operations_stay_on_internal_endpoint() -> None:
    storage = S3PrivateAudioStorage(build_settings(s3_public_endpoint=PUBLIC_ENDPOINT))

    assert storage.client.meta.endpoint_url == INTERNAL_ENDPOINT
    assert storage.presign_client.meta.endpoint_url == PUBLIC_ENDPOINT
