from app.models import Message, PrivateVentSession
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


def test_private_vent_creates_no_message_or_partner_event(
    auth_runtime: tuple[TestClient, sessionmaker[Session]],
) -> None:
    client, session_factory = auth_runtime
    alice = register(client, "alice@example.com")
    bob = register(client, "bob@example.com")
    couple = pair_users(client, alice, bob)
    live_path = f"/api/v1/messages/live/{couple['id']}"

    with client.websocket_connect(live_path, headers=headers(bob)) as bob_live:
        created = client.post(
            "/api/v1/private-vents",
            headers=headers(alice),
            json={"text": "我只是想先整理自己的感受，不准备发给对方。"},
        )
        assert created.status_code == 201

        bob_live.send_text("ping")
        assert bob_live.receive_json() == {"type": "pong"}

    messages = client.get("/api/v1/messages", headers=headers(bob))
    assert messages.status_code == 200
    assert messages.json()["items"] == []
    with session_factory() as session:
        assert session.scalar(select(func.count()).select_from(Message)) == 0
        reflection = session.scalar(select(PrivateVentSession))
        assert reflection is not None
        assert reflection.user_id == alice["user"]["id"]

    payload = created.json()
    assert "couple_id" not in payload
    flattened_keys = {
        key for section in (payload, payload["analysis"], payload["drafts"]) for key in section
    }
    assert not any(
        marker in key for key in flattened_keys for marker in ("safety", "risk", "emergency")
    )
    assert "couple_id" not in PrivateVentSession.__table__.columns
    assert not any(
        marker in column.name
        for column in PrivateVentSession.__table__.columns
        for marker in ("safety", "risk", "emergency")
    )
