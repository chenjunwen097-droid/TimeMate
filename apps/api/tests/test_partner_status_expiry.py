from datetime import UTC, datetime

from app.models import Message, PartnerCommunicationStatus
from fastapi.testclient import TestClient
from sqlalchemy import func, select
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


def test_status_expiry_is_server_authoritative_and_emits_no_message_or_event(
    auth_runtime: tuple[TestClient, sessionmaker[Session]],
) -> None:
    client, session_factory = auth_runtime
    alice = register(client, "alice@example.com")
    bob = register(client, "bob@example.com")
    couple = pair_users(client, alice, bob)
    now = datetime(2026, 11, 15, 10, 0, tzinfo=UTC)
    client.app.state.partner_status_clock = lambda: now
    live_path = f"/api/v1/messages/live/{couple['id']}"

    with client.websocket_connect(live_path, headers=headers(bob)) as bob_live:
        created = client.put(
            "/api/v1/partner-status",
            headers=headers(alice),
            json={"kind": "unavailable"},
        )
        assert created.status_code == 200
        bob_live.send_text("ping")
        assert bob_live.receive_json() == {"type": "pong"}

        now = datetime(2026, 11, 15, 17, 59, 59, tzinfo=UTC)
        still_active = client.get(
            "/api/v1/partner-status",
            headers=headers(bob),
        )
        assert still_active.json()["partner"]["kind"] == "unavailable"

        now = datetime(2026, 11, 15, 18, 0, 0, tzinfo=UTC)
        expired = client.get(
            "/api/v1/partner-status",
            headers=headers(bob),
        )
        assert expired.json()["partner"] is None
        bob_live.send_text("ping")
        assert bob_live.receive_json() == {"type": "pong"}

    with session_factory() as session:
        assert session.scalar(select(func.count()).select_from(Message)) == 0
        assert session.scalar(select(func.count()).select_from(PartnerCommunicationStatus)) == 1
    serialized = created.text.lower()
    assert not any(
        marker in serialized for marker in ("overdue", "reminder", "score", "escalation")
    )


def test_non_member_cannot_read_or_change_partner_status(
    auth_runtime: tuple[TestClient, sessionmaker[Session]],
) -> None:
    client, _session_factory = auth_runtime
    alice = register(client, "alice@example.com")
    bob = register(client, "bob@example.com")
    charlie = register(client, "charlie@example.com")
    pair_users(client, alice, bob)

    get_status = client.get(
        "/api/v1/partner-status",
        headers=headers(charlie),
    )
    set_status = client.put(
        "/api/v1/partner-status",
        headers=headers(charlie),
        json={"kind": "available"},
    )
    clear_status = client.delete(
        "/api/v1/partner-status",
        headers=headers(charlie),
    )

    assert get_status.status_code == 403
    assert set_status.status_code == 403
    assert clear_status.status_code == 403
    assert get_status.json()["error"]["code"] == "not_couple_member"
