from datetime import UTC, datetime

from fastapi.testclient import TestClient
from sqlalchemy.orm import Session, sessionmaker


def register(client: TestClient, email: str) -> dict:
    response = client.post(
        "/api/v1/auth/register",
        json={"email": email, "password": "correct horse battery staple"},
    )
    assert response.status_code == 201
    return response.json()


def headers(tokens: dict) -> dict[str, str]:
    return {"Authorization": f"Bearer {tokens['access_token']}"}


def pair_users(client: TestClient, first: dict, second: dict) -> dict:
    invitation = client.post(
        "/api/v1/couples/invitations",
        headers=headers(first),
    )
    assert invitation.status_code == 201
    paired = client.post(
        "/api/v1/couples/bind",
        headers=headers(second),
        json={"code": invitation.json()["code"]},
    )
    assert paired.status_code == 201
    return paired.json()


def test_default_status_expires_after_eight_hours_and_is_visible_to_partner(
    auth_runtime: tuple[TestClient, sessionmaker[Session]],
) -> None:
    client, _session_factory = auth_runtime
    alice = register(client, "alice@example.com")
    bob = register(client, "bob@example.com")
    pair_users(client, alice, bob)
    now = datetime(2026, 11, 15, 10, 0, tzinfo=UTC)
    client.app.state.partner_status_clock = lambda: now

    created = client.put(
        "/api/v1/partner-status",
        headers=headers(alice),
        json={"kind": "available"},
    )
    partner_view = client.get(
        "/api/v1/partner-status",
        headers=headers(bob),
    )

    assert created.status_code == 200
    status = created.json()
    assert status["kind"] == "available"
    assert status["user_id"] == alice["user"]["id"]
    assert datetime.fromisoformat(status["expires_at"].replace("Z", "+00:00")) == (
        datetime(2026, 11, 15, 18, 0, tzinfo=UTC)
    )
    assert partner_view.status_code == 200
    assert partner_view.json()["mine"] is None
    assert partner_view.json()["partner"]["expires_at"] == status["expires_at"]


def test_reply_by_requires_a_future_time_within_twenty_four_hours(
    auth_runtime: tuple[TestClient, sessionmaker[Session]],
) -> None:
    client, _session_factory = auth_runtime
    alice = register(client, "alice@example.com")
    bob = register(client, "bob@example.com")
    pair_users(client, alice, bob)
    now = datetime(2026, 11, 15, 10, 0, tzinfo=UTC)
    client.app.state.partner_status_clock = lambda: now

    missing_time = client.put(
        "/api/v1/partner-status",
        headers=headers(alice),
        json={"kind": "reply_by"},
    )
    too_far = client.put(
        "/api/v1/partner-status",
        headers=headers(alice),
        json={
            "kind": "reply_by",
            "expires_at": "2026-11-16T10:00:01+00:00",
        },
    )
    valid = client.put(
        "/api/v1/partner-status",
        headers=headers(alice),
        json={
            "kind": "reply_by",
            "expires_at": "2026-11-15T21:30:00+00:00",
        },
    )

    assert missing_time.status_code == 422
    assert missing_time.json()["error"]["code"] == "reply_by_time_required"
    assert too_far.status_code == 422
    assert too_far.json()["error"]["code"] == "status_expiry_out_of_range"
    assert valid.status_code == 200
    assert valid.json()["expires_at"] == "2026-11-15T21:30:00Z"


def test_owner_can_replace_extend_and_clear_within_the_original_day(
    auth_runtime: tuple[TestClient, sessionmaker[Session]],
) -> None:
    client, _session_factory = auth_runtime
    alice = register(client, "alice@example.com")
    bob = register(client, "bob@example.com")
    pair_users(client, alice, bob)
    now = datetime(2026, 11, 15, 10, 0, tzinfo=UTC)
    client.app.state.partner_status_clock = lambda: now

    created = client.put(
        "/api/v1/partner-status",
        headers=headers(alice),
        json={"kind": "cool_down"},
    ).json()
    now = datetime(2026, 11, 15, 12, 0, tzinfo=UTC)
    replaced = client.put(
        "/api/v1/partner-status",
        headers=headers(alice),
        json={"kind": "available"},
    )
    extended = client.put(
        "/api/v1/partner-status",
        headers=headers(alice),
        json={
            "kind": "available",
            "expires_at": "2026-11-15T20:30:00+00:00",
        },
    )
    partner_view = client.get(
        "/api/v1/partner-status",
        headers=headers(bob),
    )
    cleared = client.delete(
        "/api/v1/partner-status",
        headers=headers(alice),
    )
    after_clear = client.get(
        "/api/v1/partner-status",
        headers=headers(bob),
    )

    assert created["expires_at"] == "2026-11-15T18:00:00Z"
    assert replaced.status_code == 200
    assert replaced.json()["kind"] == "available"
    assert replaced.json()["created_at"] == created["created_at"]
    assert replaced.json()["expires_at"] == "2026-11-15T20:00:00Z"
    assert extended.status_code == 200
    assert extended.json()["expires_at"] == "2026-11-15T20:30:00Z"
    assert partner_view.json()["partner"]["kind"] == "available"
    assert partner_view.json()["partner"]["expires_at"] == extended.json()["expires_at"]
    assert cleared.status_code == 204
    assert after_clear.json() == {"mine": None, "partner": None}
