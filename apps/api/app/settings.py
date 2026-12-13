from functools import lru_cache

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_prefix="TIMEMATE_",
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    service_name: str = "timemate-api"
    version: str = "0.1.0"
    environment: str = "development"
    database_url: str = "postgresql+psycopg://timemate:timemate@localhost:5432/timemate"
    redis_url: str = "redis://localhost:6379/0"
    s3_endpoint: str = "http://localhost:9000"
    # Public object-storage endpoint embedded in presigned URLs returned to clients,
    # e.g. http://47.115.148.30:9000 now and https://media.<domain> after ICP filing.
    # When unset, presigned URLs use s3_endpoint.
    s3_public_endpoint: str | None = None
    s3_access_key: str = "timemate-local"
    s3_secret_key: str = "timemate-local-secret"
    s3_bucket: str = "timemate-private"
    jwt_secret: str = Field(
        default="development-only-secret-change-me-32chars",
        min_length=32,
    )
    jwt_issuer: str = "timemate-api"
    jwt_audience: str = "timemate-clients"
    access_token_minutes: int = 240
    refresh_token_days: int = 90
    cors_origins: list[str] = Field(default_factory=list)
    invitation_secret: str = Field(
        default="development-only-invitation-secret-change-me",
        min_length=32,
    )
    stt_base_url: str = ""
    stt_model: str = "sensevoice"
    stt_language: str = "zh"
    stt_timeout_seconds: float = 90
    stt_api_key: str | None = None

    # MaMai AI Providers (DeepSeek + Zhipu GLM)
    ai_enabled: bool = True
    deepseek_api_key: str | None = None
    deepseek_base_url: str = "https://api.deepseek.com/v1"
    deepseek_model: str = "deepseek-chat"
    zhipu_api_key: str | None = None
    zhipu_base_url: str = "https://open.bigmodel.cn/api/paas/v4"
    glm_primary_models: list[str] = Field(
        default_factory=lambda: ["glm-4.7-flash", "glm-4.5-flash", "glm-4-flash-250414"]
    )
    glm_fast_models: list[str] = Field(
        default_factory=lambda: ["glm-4.5-flash", "glm-4-flash-250414", "glm-4.7-flash"]
    )
    glm_vision_model: str = "glm-4.6v-flash"
    glm_thinking_model: str = "glm-4.1v-thinking-flash"
    zhipu_embedding_model: str = "embedding-3"
    glm_max_concurrency: int = 2
    rag_use_remote_embedding: bool = False
    ai_timeout_seconds: float = 25.0
    # Hard cap across all provider candidates + repair rounds per call.
    ai_total_deadline_seconds: float = 60.0


@lru_cache
def get_settings() -> Settings:
    return Settings()
