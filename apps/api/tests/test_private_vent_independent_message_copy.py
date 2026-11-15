from datetime import UTC, datetime, timedelta

from app.models import PrivateVentSession
from app.private_vent.retention import cleanup_private_vent_data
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


class EmptyStorage:
    def delete(self, _object_key: str) -> None:
        return None


def test_expiring_private_source_does_not_alter_sent_message_or_notify_partner(
    auth_runtime: tuple[TestClient, sessionmaker[Session]],
) -> None:
    client, session_factory = auth_runtime
    alice = register(client, "alice@example.com")
    bob = register(client, "bob@example.com")
    couple = pair_users(client, alice, bob)
    reflection = client.post(
        "/api/v1/private-vents",
        headers=headers(alice),
        json={"text": "我先私密整理，再决定怎么发出。"},
    ).json()
    chosen_draft = reflection["drafts"]["need_minimal"]
    sent = client.post(
        "/api/v1/messages",
        headers={
            **headers(alice),
            "Idempotency-Key": "private-source-independent-copy",
        },
        json={"content": chosen_draft},
    ).json()
    now = datetime.now(UTC)
    with session_factory() as session:
        source = session.get(PrivateVentSession, reflection["id"])
        assert source is not None
        source.expires_at = now - timedelta(seconds=1)
        session.commit()

    live_path = f"/api/v1/messages/live/{couple['id']}"
    with client.websocket_connect(live_path, headers=headers(bob)) as bob_live:
        report = cleanup_private_vent_data(
            session_factory=session_factory,
            storage=EmptyStorage(),
            now=now,
        )
        assert report.reflections_deleted == 1
        bob_live.send_text("ping")
        assert bob_live.receive_json() == {"type": "pong"}

    message = client.get(
        f"/api/v1/messages/{sent['id']}",
        headers=headers(bob),
    )
    assert message.status_code == 200
    assert message.json()["content"] == chosen_draft
    assert (
        client.get(
            f"/api/v1/private-vents/{reflection['id']}",
            headers=headers(alice),
        ).status_code
        == 404
    )
