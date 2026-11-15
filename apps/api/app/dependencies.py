from typing import Protocol

import boto3
import redis
from botocore.config import Config
from sqlalchemy import create_engine, text

from app.settings import Settings


class DependencyProbe(Protocol):
    def check(self) -> dict[str, bool]: ...


class ServiceDependencyProbe:
    def __init__(self, settings: Settings) -> None:
        self.settings = settings

    def check(self) -> dict[str, bool]:
        return {
            "database": self._database_ready(),
            "redis": self._redis_ready(),
            "object_storage": self._object_storage_ready(),
        }

    def _database_ready(self) -> bool:
        try:
            engine = create_engine(
                self.settings.database_url,
                pool_pre_ping=True,
                connect_args={"connect_timeout": 2},
            )
            with engine.connect() as connection:
                connection.execute(text("SELECT 1"))
            engine.dispose()
            return True
        except Exception:
            return False

    def _redis_ready(self) -> bool:
        try:
            client = redis.Redis.from_url(
                self.settings.redis_url,
                socket_connect_timeout=2,
                socket_timeout=2,
            )
            return bool(client.ping())
        except Exception:
            return False

    def _object_storage_ready(self) -> bool:
        try:
            client = boto3.client(
                "s3",
                endpoint_url=self.settings.s3_endpoint,
                aws_access_key_id=self.settings.s3_access_key,
                aws_secret_access_key=self.settings.s3_secret_key,
                config=Config(
                    connect_timeout=2,
                    read_timeout=2,
                    retries={"max_attempts": 0},
                ),
                region_name="us-east-1",
            )
            client.head_bucket(Bucket=self.settings.s3_bucket)
            return True
        except Exception:
            return False
