"""Ticket 05: B5 production fail-fast + B6 rate limits + I9 auth lifecycle."""

from pathlib import Path

import pytest
from app import models  # noqa: F401
from app.db import Base
from app.main import create_app
from app.models import RefreshToken
from app.rate_limit import RateLimiter
from app.settings import Settings
from fastapi.testclient import TestClient
from pydantic import ValidationError
from sqlalchemy import create_engine, update
from sqlalchemy.orm import sessionmaker

REPO_ROOT = Path(__file__).resolve().parents[3]

STRONG = {
    "jwt_secret": "prod-jwt-secret-value-at-least-32-chars-long",
    "invitation_secret": "prod-invitation-secret-at-least-32-chars",
    "s3_access_key": "prod-access-key",
    "s3_secret_key": "prod-secret-key-value",
    "database_url": "postgresql+psycopg://timemate:strong-db-pass@postgres:5432/timemate",
    "redis_url": "redis://:strong-redis-pass@redis:6379/0",
}


def make_client(tmp_path, **settings_overrides):
    engine = create_engine(
        f"sqlite+pysqlite:///{tmp_path / 'infra.db'}",
        connect_args={"check_same_thread": False},
    )
    Base.metadata.create_all(engine)
    session_factory = sessionmaker(bind=engine, expire_on_commit=False)
    values = {
        "database_url": f"sqlite+pysqlite:///{tmp_path / 'infra.db'}",
        "jwt_secret": "test-jwt-secret-value-at-least-32-chars",
        "ai_enabled": False,
        **settings_overrides,
    }
    settings = Settings(**values)
    app = create_app(settings=settings, auth_engine=engine)
    return TestClient(app), session_factory, engine


def register(client, email="alice@example.com"):
    response = client.post(
        "/api/v1/auth/register",
        json={"email": email, "password": "correct horse battery"},
    )
    assert response.status_code == 201, response.text
    return response.json()


def headers(tokens):
    return {"Authorization": f"Bearer {tokens['access_token']}"}


# --- B5 fail-fast -----------------------------------------------------------


def test_production_with_development_defaults_fails_fast():
    with pytest.raises(ValidationError) as excinfo:
        Settings(environment="production")
    message = str(excinfo.value)
    for field in ("jwt_secret", "invitation_secret", "s3_access_key", "s3_secret_key"):
        assert field in message


def test_production_with_placeholder_change_me_secrets_fails_fast():
    with pytest.raises(ValidationError):
        Settings(
            environment="production",
            **{**STRONG, "jwt_secret": "change-me-change-me-change-me-32chars"},
        )


def test_production_with_strong_secrets_is_accepted():
    settings = Settings(environment="production", **STRONG)
    assert settings.environment == "production"


def test_development_defaults_still_work():
    assert Settings(environment="development").environment == "development"


def test_production_disables_docs_and_openapi(tmp_path):
    client, _factory, engine = make_client(tmp_path, environment="production", **STRONG)
    with client:
        assert client.get("/docs").status_code == 404
        assert client.get("/redoc").status_code == 404
        assert client.get("/openapi.json").status_code == 404
        assert client.get("/api/v1/health").status_code == 200
    engine.dispose()


def test_development_keeps_docs(tmp_path):
    client, _factory, engine = make_client(tmp_path)
    with client:
        assert client.get("/docs").status_code == 200
    engine.dispose()


def test_compose_prod_requires_secrets_and_dockerfile_restricts_forwarded_ips():
    compose = (REPO_ROOT / "compose.prod.yaml").read_text()
    for var in (
        "TIMEMATE_JWT_SECRET",
        "TIMEMATE_INVITATION_SECRET",
        "TIMEMATE_REDIS_PASSWORD",
        "TIMEMATE_MINIO_ROOT_USER",
        "TIMEMATE_MINIO_ROOT_PASSWORD",
        "TIMEMATE_S3_BUCKET",
        "TIMEMATE_POSTGRES_PASSWORD",
    ):
        assert f"${{{var}:?" in compose, var
    dockerfile = (REPO_ROOT / "apps/api/Dockerfile").read_text()
    assert '"--forwarded-allow-ips", "*"' not in dockerfile
    assert "127.0.0.1" in dockerfile


# --- B6 rate limits ---------------------------------------------------------


def test_login_rate_limited_per_account(tmp_path):
    client, _factory, engine = make_client(tmp_path, rate_limit_login_max=3)
    with client:
        register(client)
        for _ in range(3):
            response = client.post(
                "/api/v1/auth/login",
                json={"email": "alice@example.com", "password": "wrong password"},
            )
            assert response.status_code == 401
        blocked = client.post(
            "/api/v1/auth/login",
            json={"email": "alice@example.com", "password": "correct horse battery"},
        )
        assert blocked.status_code == 429
        assert blocked.json()["error"]["code"] == "rate_limited"
        assert int(blocked.headers["Retry-After"]) >= 1
    engine.dispose()


def test_register_rate_limited_per_ip(tmp_path):
    client, _factory, engine = make_client(tmp_path, rate_limit_register_max=2)
    with client:
        register(client, "a@example.com")
        register(client, "b@example.com")
        blocked = client.post(
            "/api/v1/auth/register",
            json={"email": "c@example.com", "password": "correct horse battery"},
        )
        assert blocked.status_code == 429
    engine.dispose()


def test_invite_redeem_failures_lock_out(tmp_path):
    client, _factory, engine = make_client(tmp_path, rate_limit_invite_failure_max=3)
    with client:
        bob = register(client, "bob@example.com")
        for _ in range(3):
            response = client.post(
                "/api/v1/couples/bind", headers=headers(bob), json={"code": "000000"}
            )
            assert response.status_code in (404, 409, 410)
        blocked = client.post(
            "/api/v1/couples/bind", headers=headers(bob), json={"code": "111111"}
        )
        assert blocked.status_code == 429
        assert blocked.json()["error"]["code"] == "rate_limited"
    engine.dispose()


def test_ai_quota_per_user(tmp_path):
    client, _factory, engine = make_client(tmp_path, rate_limit_ai_max=2)
    with client:
        alice = register(client)
        for _ in range(2):
            response = client.post(
                "/api/v1/mamai/messages",
                headers=headers(alice),
                json={"content": "hello", "mode": "private"},
            )
            assert response.status_code != 429, response.text
        blocked = client.post(
            "/api/v1/mamai/messages",
            headers=headers(alice),
            json={"content": "hello", "mode": "private"},
        )
        assert blocked.status_code == 429
        assert int(blocked.headers["Retry-After"]) >= 1
    engine.dispose()


def test_stt_quota_per_user(tmp_path):
    client, _factory, engine = make_client(tmp_path, rate_limit_stt_max=2)
    with client:
        alice = register(client)
        for _ in range(2):
            response = client.post(
                "/api/v1/speech-to-text/nope/transcribe", headers=headers(alice)
            )
            assert response.status_code != 429
        blocked = client.post(
            "/api/v1/speech-to-text/nope/transcribe", headers=headers(alice)
        )
        assert blocked.status_code == 429
    engine.dispose()


class _BrokenRedis:
    def incr(self, key):
        raise ConnectionError("redis down")

    def ttl(self, key):
        raise ConnectionError("redis down")

    def expire(self, key, seconds):
        raise ConnectionError("redis down")

    def get(self, key):
        raise ConnectionError("redis down")

    def delete(self, key):
        raise ConnectionError("redis down")


class _FakeRedis:
    def __init__(self):
        self.store = {}
        self.ttls = {}

    def incr(self, key):
        self.store[key] = self.store.get(key, 0) + 1
        return self.store[key]

    def ttl(self, key):
        return self.ttls.get(key, -1)

    def expire(self, key, seconds):
        self.ttls[key] = seconds
        return True

    def get(self, key):
        value = self.store.get(key)
        return None if value is None else str(value).encode()

    def delete(self, key):
        self.store.pop(key, None)
        return 1


def test_rate_limiter_falls_back_to_memory_when_redis_unavailable():
    limiter = RateLimiter(Settings(ai_enabled=False), redis_client=_BrokenRedis())
    assert limiter.hit("k", limit=2, window_seconds=60).allowed
    assert limiter.hit("k", limit=2, window_seconds=60).allowed
    blocked = limiter.hit("k", limit=2, window_seconds=60)
    assert not blocked.allowed
    assert blocked.retry_after_seconds >= 1


def test_rate_limiter_uses_redis_when_available():
    fake = _FakeRedis()
    limiter = RateLimiter(Settings(ai_enabled=False), redis_client=fake)
    assert limiter.hit("k", limit=1, window_seconds=60).allowed
    assert not limiter.hit("k", limit=1, window_seconds=60).allowed
    assert fake.store["k"] == 2
    limiter.clear("k")
    assert limiter.peek("k") == 0


# --- I9 ---------------------------------------------------------------------


def test_partner_response_hides_email_and_gender(tmp_path):
    client, _factory, engine = make_client(tmp_path)
    with client:
        alice = register(client, "alice@example.com")
        bob = register(client, "bob@example.com")
        invitation = client.post(
            "/api/v1/couples/invitations", headers=headers(alice)
        ).json()
        paired = client.post(
            "/api/v1/couples/bind",
            headers=headers(bob),
            json={"code": invitation["code"]},
        )
        assert paired.status_code == 201, paired.text
        partner = paired.json()["partner"]
        assert "email" not in partner
        assert "gender" not in partner
        assert partner["nickname"]
        view = client.get("/api/v1/couples/me", headers=headers(alice)).json()
        assert "email" not in view["partner"]
        assert "gender" not in view["partner"]
    engine.dispose()


def test_register_duplicate_email_uses_generic_message(tmp_path):
    client, _factory, engine = make_client(tmp_path)
    with client:
        register(client)
        response = client.post(
            "/api/v1/auth/register",
            json={"email": "alice@example.com", "password": "another safe password"},
        )
        assert response.status_code == 409
        assert "already registered" not in response.text.lower()
    engine.dispose()


def test_refresh_replay_within_grace_returns_same_refresh_token(tmp_path):
    client, _factory, engine = make_client(tmp_path)
    with client:
        original = register(client)
        rotated = client.post(
            "/api/v1/auth/refresh", json={"refresh_token": original["refresh_token"]}
        )
        assert rotated.status_code == 200
        replay = client.post(
            "/api/v1/auth/refresh", json={"refresh_token": original["refresh_token"]}
        )
        assert replay.status_code == 200, replay.text
        assert replay.json()["refresh_token"] == rotated.json()["refresh_token"]
        # The successor token remains usable afterwards.
        follow_up = client.post(
            "/api/v1/auth/refresh",
            json={"refresh_token": rotated.json()["refresh_token"]},
        )
        assert follow_up.status_code == 200
    engine.dispose()


def test_refresh_replay_after_grace_revokes_family(tmp_path):
    client, session_factory, engine = make_client(tmp_path)
    with client:
        original = register(client)
        rotated = client.post(
            "/api/v1/auth/refresh", json={"refresh_token": original["refresh_token"]}
        ).json()
        with session_factory() as session:
            # Backdate well beyond the grace window.
            from datetime import UTC, datetime, timedelta

            session.execute(
                update(RefreshToken)
                .where(RefreshToken.replaced_by_jti.is_not(None))
                .values(revoked_at=datetime.now(UTC) - timedelta(hours=1))
            )
            session.commit()
        replay = client.post(
            "/api/v1/auth/refresh", json={"refresh_token": original["refresh_token"]}
        )
        assert replay.status_code == 401
        assert "reuse" in replay.text.lower()
        successor = client.post(
            "/api/v1/auth/refresh", json={"refresh_token": rotated["refresh_token"]}
        )
        assert successor.status_code == 401
    engine.dispose()


def test_miss_send_quota_per_user(tmp_path):
    client, _factory, engine = make_client(tmp_path, rate_limit_miss_max=2)
    with client:
        alice = register(client)
        for _ in range(2):
            response = client.post("/api/v1/doll-light/miss", headers=headers(alice))
            assert response.status_code != 429
        blocked = client.post("/api/v1/doll-light/miss", headers=headers(alice))
        assert blocked.status_code == 429
    engine.dispose()
