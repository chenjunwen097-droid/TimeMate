from datetime import datetime

from app.models import PrivateVentSession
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


def test_owner_can_create_and_read_a_private_reflection(
    auth_runtime: tuple[TestClient, sessionmaker[Session]],
) -> None:
    client, _session_factory = auth_runtime
    alice = register(client, "alice@example.com")
    text = "今天等消息的时候我有点失落，也有点想你。"

    created = client.post(
        "/api/v1/private-vents",
        headers=headers(alice),
        json={"text": text},
    )

    assert created.status_code == 201
    reflection = created.json()
    assert reflection["source_text"] == text
    assert all(
        reflection["analysis"][field].strip()
        for field in (
            "surface_emotion",
            "triggering_event",
            "possible_need",
            "desired_response",
        )
    )
    assert reflection["drafts"]["original"] == text
    assert len(set(reflection["drafts"].values())) == 3
    created_at = datetime.fromisoformat(reflection["created_at"].replace("Z", "+00:00"))
    expires_at = datetime.fromisoformat(reflection["expires_at"].replace("Z", "+00:00"))
    assert (expires_at - created_at).days == 30

    fetched = client.get(
        f"/api/v1/private-vents/{reflection['id']}",
        headers=headers(alice),
    )
    assert fetched.status_code == 200
    assert fetched.json()["id"] == reflection["id"]
    assert fetched.json()["analysis"] == reflection["analysis"]
    assert fetched.json()["drafts"] == reflection["drafts"]


def test_source_matching_a_generated_phrase_still_has_three_distinct_drafts(
    auth_runtime: tuple[TestClient, sessionmaker[Session]],
) -> None:
    client, _session_factory = auth_runtime
    alice = register(client, "alice@example.com")

    created = client.post(
        "/api/v1/private-vents",
        headers=headers(alice),
        json={"text": "我现在有点失落，也有点想你。"},
    )

    assert created.status_code == 201
    assert len(set(created.json()["drafts"].values())) == 3


def test_invalid_provider_output_is_not_persisted(
    auth_runtime: tuple[TestClient, sessionmaker[Session]],
) -> None:
    client, session_factory = auth_runtime
    alice = register(client, "alice@example.com")

    class InvalidProvider:
        def analyze(self, _text: str):
            return {
                "analysis": {
                    "surface_emotion": "",
                    "triggering_event": "等待消息",
                    "possible_need": "被回应",
                    "desired_response": "明确回复时间",
                },
                "drafts": {
                    "emotion_only": "我有点失落。",
                    "need_minimal": "我想知道什么时候方便回。",
                    "original": "原文",
                },
            }

    client.app.state.private_vent_provider = InvalidProvider()
    created = client.post(
        "/api/v1/private-vents",
        headers=headers(alice),
        json={"text": "我今天有点失落。"},
    )

    assert created.status_code == 502
    assert created.json()["error"]["code"] == "analysis_failed"
    with session_factory() as session:
        assert session.scalar(select(func.count()).select_from(PrivateVentSession)) == 0


def test_provider_failure_returns_controlled_error_without_persistence(
    auth_runtime: tuple[TestClient, sessionmaker[Session]],
) -> None:
    client, session_factory = auth_runtime
    alice = register(client, "alice@example.com")

    class FailingProvider:
        def analyze(self, _text: str):
            raise RuntimeError("provider unavailable")

    client.app.state.private_vent_provider = FailingProvider()
    created = client.post(
        "/api/v1/private-vents",
        headers=headers(alice),
        json={"text": "这次分析服务没有响应。"},
    )

    assert created.status_code == 502
    assert created.json()["error"]["code"] == "analysis_failed"
    with session_factory() as session:
        assert session.scalar(select(func.count()).select_from(PrivateVentSession)) == 0


def test_only_owner_can_read_or_delete_private_reflection(
    auth_runtime: tuple[TestClient, sessionmaker[Session]],
) -> None:
    client, _session_factory = auth_runtime
    alice = register(client, "alice@example.com")
    bob = register(client, "bob@example.com")
    reflection = client.post(
        "/api/v1/private-vents",
        headers=headers(alice),
        json={"text": "这段只属于我。"},
    ).json()
    path = f"/api/v1/private-vents/{reflection['id']}"

    bob_get = client.get(path, headers=headers(bob))
    bob_delete = client.delete(path, headers=headers(bob))

    assert bob_get.status_code == 404
    assert bob_delete.status_code == 404
    assert bob_get.json() == bob_delete.json()
    assert bob_get.json()["error"]["code"] == "private_vent_not_found"
    assert reflection["source_text"] not in bob_get.text
    assert reflection["source_text"] not in bob_delete.text

    owner_delete = client.delete(path, headers=headers(alice))
    assert owner_delete.status_code == 204
    assert client.get(path, headers=headers(alice)).status_code == 404
