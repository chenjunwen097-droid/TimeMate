from fastapi.testclient import TestClient
from sqlalchemy.orm import Session, sessionmaker


def register(
    client: TestClient,
    email: str = "lin@example.com",
    password: str = "correct horse battery staple",
) -> dict:
    response = client.post(
        "/api/v1/auth/register",
        json={"email": email, "password": password},
    )
    assert response.status_code == 201
    return response.json()


def test_register_returns_tokens_and_safe_current_user(
    auth_runtime: tuple[TestClient, sessionmaker[Session]],
) -> None:
    client, _session_factory = auth_runtime

    payload = register(client)

    assert payload["token_type"] == "bearer"
    assert payload["access_token"]
    assert payload["refresh_token"]
    assert payload["user"]["email"] == "lin@example.com"
    assert payload["user"]["avatar_key"] == "lavender"
    assert payload["user"]["gender"] is None
    assert "password" not in payload["user"]

    response = client.get(
        "/api/v1/auth/me",
        headers={"Authorization": f"Bearer {payload['access_token']}"},
    )

    assert response.status_code == 200
    assert response.json()["email"] == "lin@example.com"
    assert "password" not in response.text.lower()
    assert "hash" not in response.text.lower()


def test_registration_persists_the_chosen_nickname(
    auth_runtime: tuple[TestClient, sessionmaker[Session]],
) -> None:
    client, _session_factory = auth_runtime

    payload = client.post(
        "/api/v1/auth/register",
        json={
            "nickname": "小满",
            "email": "nickname@example.com",
            "password": "correct horse battery staple",
        },
    ).json()

    assert payload["user"]["nickname"] == "小满"
    current = client.get(
        "/api/v1/auth/me",
        headers={"Authorization": f"Bearer {payload['access_token']}"},
    )
    assert current.status_code == 200
    assert current.json()["nickname"] == "小满"


def test_user_can_update_nickname_avatar_and_optional_gender(
    auth_runtime: tuple[TestClient, sessionmaker[Session]],
) -> None:
    client, _session_factory = auth_runtime
    registered = register(client)

    updated = client.patch(
        "/api/v1/auth/me",
        headers={"Authorization": f"Bearer {registered['access_token']}"},
        json={
            "nickname": "阿月",
            "avatar_key": "mint",
            "gender": "female",
        },
    )
    current = client.get(
        "/api/v1/auth/me",
        headers={"Authorization": f"Bearer {registered['access_token']}"},
    )

    assert updated.status_code == 200
    assert updated.json()["nickname"] == "阿月"
    assert updated.json()["avatar_key"] == "mint"
    assert updated.json()["gender"] == "female"
    assert current.json() == updated.json()


def test_user_can_clear_optional_gender_without_changing_nickname(
    auth_runtime: tuple[TestClient, sessionmaker[Session]],
) -> None:
    client, _session_factory = auth_runtime
    registered = register(client)
    headers = {"Authorization": f"Bearer {registered['access_token']}"}
    client.patch(
        "/api/v1/auth/me",
        headers=headers,
        json={"gender": "male"},
    )

    cleared = client.patch(
        "/api/v1/auth/me",
        headers=headers,
        json={"gender": None},
    )

    assert cleared.status_code == 200
    assert cleared.json()["nickname"] == "lin"
    assert cleared.json()["gender"] is None


def test_registration_without_a_nickname_uses_the_email_prefix_for_compatibility(
    auth_runtime: tuple[TestClient, sessionmaker[Session]],
) -> None:
    client, _session_factory = auth_runtime

    payload = register(client, email="legacy-user@example.com")

    assert payload["user"]["nickname"] == "legacy-user"


def test_register_rejects_duplicate_email_with_normalized_case(
    auth_runtime: tuple[TestClient, sessionmaker[Session]],
) -> None:
    client, _session_factory = auth_runtime
    register(client, email="Lin@Example.com")

    response = client.post(
        "/api/v1/auth/register",
        json={"email": "lin@example.com", "password": "another safe password"},
    )

    assert response.status_code == 409
    assert response.json()["error"]["message"] == "Unable to register with this email"


def test_login_uses_generic_failure_for_unknown_email_and_bad_password(
    auth_runtime: tuple[TestClient, sessionmaker[Session]],
) -> None:
    client, _session_factory = auth_runtime
    register(client)

    unknown = client.post(
        "/api/v1/auth/login",
        json={"email": "missing@example.com", "password": "wrong password"},
    )
    wrong = client.post(
        "/api/v1/auth/login",
        json={"email": "lin@example.com", "password": "wrong password"},
    )

    assert unknown.status_code == wrong.status_code == 401
    assert unknown.json() == wrong.json()
    assert unknown.json()["error"]["message"] == "Invalid email or password"


def test_login_treats_short_invalid_password_as_generic_authentication_failure(
    auth_runtime: tuple[TestClient, sessionmaker[Session]],
) -> None:
    client, _session_factory = auth_runtime
    register(client)

    response = client.post(
        "/api/v1/auth/login",
        json={"email": "lin@example.com", "password": "short"},
    )

    assert response.status_code == 401
    assert response.json()["error"]["message"] == "Invalid email or password"


def test_login_with_valid_credentials_returns_new_token_pair(
    auth_runtime: tuple[TestClient, sessionmaker[Session]],
) -> None:
    client, _session_factory = auth_runtime
    registered = register(client)

    response = client.post(
        "/api/v1/auth/login",
        json={"email": "lin@example.com", "password": "correct horse battery staple"},
    )

    assert response.status_code == 200
    payload = response.json()
    assert payload["access_token"] != registered["access_token"]
    assert payload["refresh_token"] != registered["refresh_token"]


def test_refresh_rotates_tokens_and_logout_invalidates_the_new_refresh_token(
    auth_runtime: tuple[TestClient, sessionmaker[Session]],
) -> None:
    client, _session_factory = auth_runtime
    registered = register(client)

    refreshed = client.post(
        "/api/v1/auth/refresh",
        json={"refresh_token": registered["refresh_token"]},
    )

    assert refreshed.status_code == 200
    rotated = refreshed.json()
    assert rotated["refresh_token"] != registered["refresh_token"]

    logout = client.post(
        "/api/v1/auth/logout",
        headers={"Authorization": f"Bearer {rotated['access_token']}"},
        json={"refresh_token": rotated["refresh_token"]},
    )

    assert logout.status_code == 204

    rejected = client.post(
        "/api/v1/auth/refresh",
        json={"refresh_token": rotated["refresh_token"]},
    )
    assert rejected.status_code == 401


def test_auth_input_validation_rejects_invalid_email_and_weak_password(
    auth_runtime: tuple[TestClient, sessionmaker[Session]],
) -> None:
    client, _session_factory = auth_runtime

    invalid_email = client.post(
        "/api/v1/auth/register",
        json={"email": "not-an-email", "password": "long enough password"},
    )
    weak_password = client.post(
        "/api/v1/auth/register",
        json={"email": "valid@example.com", "password": "short"},
    )

    assert invalid_email.status_code == 422
    assert weak_password.status_code == 422


def test_auth_input_validation_rejects_blank_or_overlong_nicknames(
    auth_runtime: tuple[TestClient, sessionmaker[Session]],
) -> None:
    client, _session_factory = auth_runtime

    blank = client.post(
        "/api/v1/auth/register",
        json={
            "nickname": "   ",
            "email": "blank@example.com",
            "password": "correct horse battery staple",
        },
    )
    overlong = client.post(
        "/api/v1/auth/register",
        json={
            "nickname": "这" * 21,
            "email": "overlong@example.com",
            "password": "correct horse battery staple",
        },
    )

    assert blank.status_code == 422
    assert overlong.status_code == 422


def test_profile_validation_rejects_unknown_avatar_or_gender(
    auth_runtime: tuple[TestClient, sessionmaker[Session]],
) -> None:
    client, _session_factory = auth_runtime
    registered = register(client)
    headers = {"Authorization": f"Bearer {registered['access_token']}"}

    avatar = client.patch(
        "/api/v1/auth/me",
        headers=headers,
        json={"avatar_key": "photo-upload"},
    )
    gender = client.patch(
        "/api/v1/auth/me",
        headers=headers,
        json={"gender": "unknown"},
    )

    assert avatar.status_code == 422
    assert gender.status_code == 422
