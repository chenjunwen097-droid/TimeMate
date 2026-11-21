from datetime import timedelta
from typing import Protocol

from app.settings import Settings
from app.storage.private_audio import PresignedUpload
from app.storage.s3_clients import build_presign_s3_client


class SharedMediaStorage(Protocol):
    def create_upload_target(
        self,
        *,
        object_key: str,
        content_type: str,
        size_bytes: int,
    ) -> PresignedUpload: ...

    def create_download_url(self, *, object_key: str) -> str: ...


class S3SharedMediaStorage:
    def __init__(self, settings: Settings) -> None:
        self.settings = settings
        self.presign_client = build_presign_s3_client(settings)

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

    def create_download_url(self, *, object_key: str) -> str:
        return self.presign_client.generate_presigned_url(
            "get_object",
            Params={"Bucket": self.settings.s3_bucket, "Key": object_key},
            ExpiresIn=int(timedelta(hours=1).total_seconds()),
        )
