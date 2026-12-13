from datetime import UTC, datetime, timedelta
from typing import Protocol

from app.settings import Settings
from app.storage.private_audio import PresignedUpload
from app.storage.s3_clients import build_internal_s3_client, build_presign_s3_client

DOWNLOAD_URL_EXPIRES_IN = timedelta(hours=2)
DOWNLOAD_URL_CACHE_TTL = timedelta(minutes=45)
MAX_CACHED_DOWNLOAD_URLS = 1024


class SharedMediaStorage(Protocol):
    def delete_object(self, *, object_key: str) -> bool:
        try:
            self._get_internal_client().delete_object(
                Bucket=self.settings.s3_bucket, Key=object_key
            )
            self._download_url_cache.pop(object_key, None)
            return True
        except Exception:
            return False

    def create_upload_target(
        self,
        *,
        object_key: str,
        content_type: str,
        size_bytes: int,
    ) -> PresignedUpload: ...

    def create_download_url(self, *, object_key: str) -> str: ...

    def delete(self, object_key: str) -> None: ...

    def list_object_keys(self, prefix: str) -> list[str]: ...


class S3SharedMediaStorage:
    def __init__(self, settings: Settings) -> None:
        self.settings = settings
        self.presign_client = build_presign_s3_client(settings)
        self._internal_client = None
        self._download_url_cache: dict[str, tuple[str, datetime]] = {}

    def _get_internal_client(self):
        if self._internal_client is None:
            self._internal_client = build_internal_s3_client(self.settings)
        return self._internal_client

    def object_exists(self, *, object_key: str) -> bool:
        try:
            self._get_internal_client().head_object(
                Bucket=self.settings.s3_bucket,
                Key=object_key,
            )
            return True
        except Exception:
            return False

    def get_bytes(self, *, object_key: str) -> bytes | None:
        try:
            response = self._get_internal_client().get_object(
                Bucket=self.settings.s3_bucket,
                Key=object_key,
            )
            return response["Body"].read()
        except Exception:
            return None

    def delete(self, object_key: str) -> None:
        self._get_internal_client().delete_object(
            Bucket=self.settings.s3_bucket,
            Key=object_key,
        )
        self._download_url_cache.pop(object_key, None)

    def list_object_keys(self, prefix: str) -> list[str]:
        client = self._get_internal_client()
        keys: list[str] = []
        paginator = client.get_paginator("list_objects_v2")
        for page in paginator.paginate(Bucket=self.settings.s3_bucket, Prefix=prefix):
            keys.extend(item["Key"] for item in page.get("Contents", []))
        return keys

    def put_bytes(self, *, object_key: str, data: bytes, content_type: str) -> bool:
        try:
            self._get_internal_client().put_object(
                Bucket=self.settings.s3_bucket,
                Key=object_key,
                Body=data,
                ContentType=content_type,
            )
            return True
        except Exception:
            return False

    def create_upload_target(
        self,
        *,
        object_key: str,
        content_type: str,
        size_bytes: int,
    ) -> PresignedUpload:
        return PresignedUpload(
            url=self.presign_client.generate_presigned_url(
                "put_object",
                Params={
                    "Bucket": self.settings.s3_bucket,
                    "Key": object_key,
                    "ContentType": content_type,
                    "ContentLength": size_bytes,
                },
                ExpiresIn=int(timedelta(minutes=15).total_seconds()),
            ),
            headers={"Content-Type": content_type},
        )

    def create_download_url(
        self,
        *,
        object_key: str,
        now: datetime | None = None,
    ) -> str:
        current_time = now or datetime.now(UTC)
        cached = self._download_url_cache.get(object_key)
        if cached is not None and cached[1] > current_time:
            return cached[0]

        url = self.presign_client.generate_presigned_url(
            "get_object",
            Params={"Bucket": self.settings.s3_bucket, "Key": object_key},
            ExpiresIn=int(DOWNLOAD_URL_EXPIRES_IN.total_seconds()),
        )
        if len(self._download_url_cache) >= MAX_CACHED_DOWNLOAD_URLS:
            self._download_url_cache.clear()
        self._download_url_cache[object_key] = (
            url,
            current_time + DOWNLOAD_URL_CACHE_TTL,
        )
        return url
