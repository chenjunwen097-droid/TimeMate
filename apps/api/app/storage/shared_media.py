from datetime import timedelta
from typing import Protocol

import boto3
from botocore.config import Config

from app.settings import Settings
from app.storage.private_audio import PresignedUpload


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
        self.client = boto3.client(
            "s3",
            endpoint_url=settings.s3_endpoint,
            aws_access_key_id=settings.s3_access_key,
            aws_secret_access_key=settings.s3_secret_key,
            config=Config(signature_version="s3v4", s3={"addressing_style": "path"}),
            region_name="us-east-1",
        )

    def create_upload_target(
        self,
        *,
        object_key: str,
        content_type: str,
        size_bytes: int,
    ) -> PresignedUpload:
        return PresignedUpload(
            url=self.client.generate_presigned_url(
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
        return self.client.generate_presigned_url(
            "get_object",
            Params={"Bucket": self.settings.s3_bucket, "Key": object_key},
            ExpiresIn=int(timedelta(hours=1).total_seconds()),
        )
