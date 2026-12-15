from functools import lru_cache
from urllib.parse import urlparse

from pydantic import Field, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

_PLACEHOLDER_MARKERS = ("development-only", "change-me", "changeme")


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_prefix="TIMEMATE_",
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    service_name: str = "timemate-api"
    log_level: str = "INFO"
    version: str = "0.1.0"
    environment: str = "development"
    database_url: str = "postgresql+psycopg://timemate:timemate@localhost:5432/timemate"
    redis_url: str = "redis://localhost:6379/0"
    s3_endpoint: str = "http://localhost:9000"
    # Public object-storage endpoint embedded in presigned URLs returned to clients,
    # e.g. https://media.mytimemateapp.com in production.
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
    rag_min_keyword_score: float = 2.0
    rag_min_vector_similarity: float = 0.30
    ai_timeout_seconds: float = 25.0
    # Hard cap across all provider candidates + repair rounds per call.
    ai_total_deadline_seconds: float = 60.0

    # Rate limits (B6). Fixed-window counters in Redis, in-memory fallback.
    rate_limit_enabled: bool = True
    rate_limit_login_max: int = 10
    rate_limit_login_window_seconds: int = 300
    rate_limit_register_max: int = 20
    rate_limit_register_email_max: int = 5
    rate_limit_register_window_seconds: int = 3600
    rate_limit_invite_failure_max: int = 5
    rate_limit_invite_window_seconds: int = 900
    rate_limit_ai_max: int = 90
    rate_limit_stt_max: int = 60
    rate_limit_miss_max: int = 60
    rate_limit_quota_window_seconds: int = 3600

    # Refresh-token rotation grace (I9): a just-rotated token replayed within
    # this window (weak-network double submit) returns the same successor
    # instead of triggering family-wide reuse revocation.
    refresh_grace_seconds: int = 30

    # Account system: email codes + SMTP (TIMEMATE_SMTP_*). Unset = log fallback.
    email_verify_code_minutes: int = 10
    password_reset_token_minutes: int = 30
    account_code_max_attempts: int = 5
    rate_limit_account_code_max: int = 5
    rate_limit_account_code_window_seconds: int = 3600
    smtp_host: str | None = None
    smtp_port: int = 587
    smtp_username: str | None = None
    smtp_password: str | None = None
    smtp_from: str | None = None
    smtp_use_tls: bool = True
    # Dev only: log the code itself. Ignored in production.
    email_dev_log_code: bool = False

    # JPush （极光推送）. Master Secret lives only in the server .env.prod
    # (TIMEMATE_JPUSH_MASTER_SECRET); empty = push disabled, sender no-ops.
    jpush_app_key: str = ""
    jpush_master_secret: str = ""
    jpush_api_base_url: str = "https://api.jpush.cn"
    jpush_timeout_seconds: float = 10.0
    jpush_max_retries: int = 2

    # MaMai trace (benchmark): persist per-request traces for offline eval.
    # Private Vent is excluded in the recorder. Admin token unset = internal
    # trace query API disabled (404).
    trace_enabled: bool = True
    trace_retention_days: int = 90
    trace_admin_token: str | None = None

    # Doll MQTT bridge: forwards phone-side doll-light writes to the ESP32
    # dolls. Disabled by default; paho-mqtt is only imported when enabled.
    # pair_id must match CFG_PAIR_ID compiled into both dolls; slot (A/B) is
    # resolved from the binding's device_label (see doll_light/mqtt_bridge.py).
    doll_mqtt_enabled: bool = False
    doll_mqtt_host: str = ""
    doll_mqtt_port: int = 1883
    doll_mqtt_pair_id: str = ""
    doll_mqtt_username: str | None = None
    doll_mqtt_password: str | None = None
    doll_mqtt_tls: bool = False
    doll_mqtt_ca_file: str | None = None
    doll_mqtt_client_id: str = "timemate-api-doll"
    doll_mqtt_keepalive: int = 60

    @property
    def is_production(self) -> bool:
        return self.environment.strip().lower() in ("production", "prod")

    @model_validator(mode="after")
    def _reject_default_secrets_in_production(self) -> "Settings":
        if not self.is_production:
            return self
        insecure: list[str] = []

        def is_placeholder(value: str | None) -> bool:
            if not value:
                return True
            lowered = value.lower()
            return any(marker in lowered for marker in _PLACEHOLDER_MARKERS)

        if is_placeholder(self.jwt_secret):
            insecure.append("jwt_secret")
        if is_placeholder(self.invitation_secret):
            insecure.append("invitation_secret")
        if is_placeholder(self.s3_access_key) or self.s3_access_key == "timemate-local":
            insecure.append("s3_access_key")
        if is_placeholder(self.s3_secret_key) or self.s3_secret_key == "timemate-local-secret":
            insecure.append("s3_secret_key")
        db_password = urlparse(self.database_url).password
        if not db_password or db_password == "timemate" or is_placeholder(db_password):
            insecure.append("database_url")
        redis_password = urlparse(self.redis_url).password
        if not redis_password or is_placeholder(redis_password):
            insecure.append("redis_url")
        if insecure:
            raise ValueError(
                "Refusing to start in production with default/placeholder "
                f"secrets for: {', '.join(insecure)}. Set real values via "
                "TIMEMATE_* environment variables."
            )
        return self


@lru_cache
def get_settings() -> Settings:
    return Settings()
