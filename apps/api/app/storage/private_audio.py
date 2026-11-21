from datetime import datetime
from typing import Protocol

from pydantic import BaseModel

from app.settings import Settings
from app.storage.s3_clients import build_internal_s3_client, build_presign_s3_client


class PresignedUpload(BaseModel):
    url: str
    method: str = "PUT"
    headers: dict[str, str]


class PrivateAudioStorage(Protocol):
    def create_upload_target(
        self,
        *,
        object_key: str,
        content_type: str,
        size_bytes: int,
        expires_at: datetime,
    ) -> PresignedUpload: ...

    def object_exists(self, object_key: str) -> bool: ...

    def download(self, object_key: str) -> bytes: ...

    def delete(self, object_key: str) -> None: ...


class S3PrivateAudioStorage:
    def __init__(self, settings: Settings) -> None:
        self.settings = settings
        self.client = build_internal_s3_client(settings)
        self.presign_client = build_presign_s3_client(settings)

    def create_upload_target(
        self,
        *,
        object_key: str,
        content_type: str,
        size_bytes: int,
        expires_at: datetime,
    ) -> PresignedUpload:
        expires_in = max(1, int((expires_at - datetime.now(expires_at.tzinfo)).total_seconds()))
        url = self.presign_client.generate_presigned_url(
            "put_object",
            Params={
                "Bucket": self.settings.s3_bucket,
                "Key": object_key,
                "ContentType": content_type,
                "ContentLength": size_bytes,
            },
            ExpiresIn=expires_in,
        )
        return PresignedUpload(
            url=url,
            headers={"Content-Type": content_type},
        )

    def object_exists(self, object_key: str) -> bool:
        try:
            self.client.head_object(Bucket=self.settings.s3_bucket, Key=object_key)
            return True
        except self.client.exceptions.ClientError:
            return False

    def download(self, object_key: str) -> bytes:
        response = self.client.get_object(
            Bucket=self.settings.s3_bucket,
            Key=object_key,
        )
        return response["Body"].read()

    def delete(self, object_key: str) -> None:
        self.client.delete_object(Bucket=self.settings.s3_bucket, Key=object_key)
