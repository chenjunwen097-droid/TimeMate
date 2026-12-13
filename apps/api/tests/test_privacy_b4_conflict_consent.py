"""Ticket 02 (B4): conflict analysis requires mutual monitoring consent."""

from app.models import ConflictAnalysis
from fastapi.testclient import TestClient
from sqlalchemy import func, select
from sqlalchemy.orm import Session, sessionmaker


def _register(client: TestClient, email: str) -> dict:
    response = client.post(
        "/api/v1/auth/register",
        json={"email": email, "password": "correct horse battery staple"},
    )
    assert response.status_code == 201
    return response.json()


def _headers(tokens: dict) -> dict[str, str]:
    return {"Authorization": f"Bearer {tokens['access_token']}"}


def _pair(client: TestClient, first: dict, second: dict) -> None:
    invitation = client.post("/api/v1/couples/invitations", headers=_headers(first))
    assert invitation.status_code == 201
    paired = client.post(
        "/api/v1/couples/bind",
        headers=_headers(second),
        json={"code": invitation.json()["code"]},
    )
    assert paired.status_code == 201


def _consent(client: TestClient, tokens: dict) -> None:
    response = client.put(
        "/api/v1/couples/me/monitoring-consent",
        headers=_headers(tokens),
        json={"enabled": True},
    )
    assert response.status_code == 200


def test_conflict_analysis_rejected_without_mutual_consent(
    auth_runtime: tuple[TestClient, sessionmaker[Session]],
) -> None:
    client, session_factory = auth_runtime
    alice = _register(client, "alice-b4@example.com")
    bob = _register(client, "bob-b4@example.com")
    _pair(client, alice, bob)

    for index in range(3):
        for tokens, key in ((alice, f"b4-msg-a-{index}"), (bob, f"b4-msg-b-{index}")):
            sent = client.post(
                "/api/v1/messages",
                headers={**_headers(tokens), "Idempotency-Key": key},
                json={"content": "你总是这样一直不回消息，算了随便你吧"},
            )
            assert sent.status_code == 201

    # Neither consented.
    rejected = client.post(
        "/api/v1/monitoring/conflict-analyses", headers=_headers(alice), json={}
    )
    assert rejected.status_code == 403
    assert rejected.json()["error"]["code"] == "monitoring_consent_required"

    # Only Alice consented.
    _consent(client, alice)
    rejected_one_side = client.post(
        "/api/v1/monitoring/conflict-analyses", headers=_headers(alice), json={}
    )
    assert rejected_one_side.status_code == 403
    assert rejected_one_side.json()["error"]["code"] == "monitoring_consent_required"

    with session_factory() as session:
        assert session.scalar(select(func.count()).select_from(ConflictAnalysis)) == 0

    # Both consented: request proceeds (evidence-gap response is fine here,
    # pre-consent messages must not be analyzed).
    _consent(client, bob)
    allowed = client.post(
        "/api/v1/monitoring/conflict-analyses", headers=_headers(alice), json={}
    )
    assert allowed.status_code == 200
    assert allowed.json()["sufficient_evidence"] is False
