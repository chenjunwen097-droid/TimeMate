from __future__ import annotations

from datetime import UTC, datetime, timedelta

from app.settings import Settings
from app.storage.shared_media import S3SharedMediaStorage


class _CountingPresignClient:
    def __init__(self) -> None:
        self.calls = 0

    def generate_presigned_url(self, _operation: str, *, Params: dict, ExpiresIn: int) -> str:
        self.calls += 1
        return f"http://minio.local/{Params['Bucket']}/{Params['Key']}?sig={self.calls}&exp={ExpiresIn}"


def test_shared_media_download_url_is_stable_within_cache_window():
    settings = Settings(s3_bucket="timemate-media")
    storage = S3SharedMediaStorage.__new__(S3SharedMediaStorage)
    storage.settings = settings
    storage.presign_client = _CountingPresignClient()
    storage._download_url_cache = {}

    t0 = datetime(2026, 11, 25, 0, 0, 0, tzinfo=UTC)
    url_1 = storage.create_download_url(object_key="couples/c1/photo.jpg", now=t0)
    url_2 = storage.create_download_url(
        object_key="couples/c1/photo.jpg",
        now=t0 + timedelta(minutes=10),
    )
    assert url_1 == url_2
    assert storage.presign_client.calls == 1

    # After 45m refresh window, it regenerates a fresh URL well before 2h expiry
    url_3 = storage.create_download_url(
        object_key="couples/c1/photo.jpg",
        now=t0 + timedelta(minutes=50),
    )
    assert url_3 != url_1
    assert storage.presign_client.calls == 2
