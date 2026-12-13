from datetime import UTC, datetime, timedelta

import jwt
from app.models import RefreshToken, User
from fastapi.testclient import TestClient
from sqlalchemy import select, update
from sqlalchemy.orm import Session, sessionmaker


def register(
    client: TestClient,
    email: str = "secure@example.com",
    password: str = "correct horse battery staple",
) -> dict:
    response = client.post(
        "/api/v1/auth/register",
        json={"email": email, "password": password},
    )
    assert response.status_code == 201
    return response.json()


def test_password_is_stored_only_as_an_argon2id_hash(
    auth_runtime: tuple[TestClient, sessionmaker[Session]],
) -> None:
    client, session_factory = auth_runtime
    password = "correct horse battery staple"
    register(client, password=password)

    with session_factory() as session:
        user = session.scalar(select(User).where(User.email == "secure@example.com"))

    assert user is not None
    assert user.password_hash != password
    assert user.password_hash.startswith("$argon2id$")
    assert password not in user.password_hash


def test_access_and_refresh_tokens_cannot_be_used_interchangeably(
    auth_runtime: tuple[TestClient, sessionmaker[Session]],
) -> None:
    client, _session_factory = auth_runtime
    tokens = register(client)

    refresh_as_access = client.get(
        "/api/v1/auth/me",
        headers={"Authorization": f"Bearer {tokens['refresh_token']}"},
    )
    access_as_refresh = client.post(
        "/api/v1/auth/refresh",
        json={"refresh_token": tokens["access_token"]},
    )

    assert refresh_as_access.status_code == 401
    assert access_as_refresh.status_code == 401

    refresh_claims = jwt.decode(tokens["refresh_token"], options={"verify_signature": False})
    access_claims = jwt.decode(tokens["access_token"], options={"verify_signature": False})
    assert refresh_claims["token_type"] == "refresh"
    assert access_claims["token_type"] == "access"


def test_refresh_token_reuse_revokes_the_entire_token_family(
    auth_runtime: tuple[TestClient, sessionmaker[Session]],
) -> None:
    client, session_factory = auth_runtime
    original = register(client)
    first_rotation = client.post(
        "/api/v1/auth/refresh",
        json={"refresh_token": original["refresh_token"]},
    )
    assert first_rotation.status_code == 200
    rotated = first_rotation.json()

    # Replay after the rotation grace window is treated as reuse (I9).
    with session_factory() as session:
        session.execute(
            update(RefreshToken)
            .where(RefreshToken.replaced_by_jti.is_not(None))
            .values(revoked_at=datetime.now(UTC) - timedelta(hours=1))
        )
        session.commit()

    replay = client.post(
        "/api/v1/auth/refresh",
        json={"refresh_token": original["refresh_token"]},
    )
    after_detection = client.post(
        "/api/v1/auth/refresh",
        json={"refresh_token": rotated["refresh_token"]},
    )

    assert replay.status_code == 401
    assert replay.json()["error"]["message"] == "Refresh token reuse detected"
    assert after_detection.status_code == 401


def test_logout_cannot_revoke_another_users_refresh_token(
    auth_runtime: tuple[TestClient, sessionmaker[Session]],
) -> None:
    client, _session_factory = auth_runtime
    first = register(client, email="first@example.com")
    second = register(client, email="second@example.com")

    response = client.post(
        "/api/v1/auth/logout",
        headers={"Authorization": f"Bearer {first['access_token']}"},
        json={"refresh_token": second["refresh_token"]},
    )

    assert response.status_code == 401

    still_valid = client.post(
        "/api/v1/auth/refresh",
        json={"refresh_token": second["refresh_token"]},
    )
    assert still_valid.status_code == 200
