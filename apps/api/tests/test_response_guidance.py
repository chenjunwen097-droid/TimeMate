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


def send_message(
    client: TestClient,
    sender: dict,
    content: str,
    idempotency_key: str,
) -> dict:
    response = client.post(
        "/api/v1/messages",
        headers={**headers(sender), "Idempotency-Key": idempotency_key},
        json={"content": content},
    )
    assert response.status_code == 201
    return response.json()


def test_guidance_has_three_editable_options_and_separates_observations_from_guesses(
    auth_runtime: tuple[TestClient, sessionmaker[Session]],
) -> None:
    client, _session_factory = auth_runtime
    alice = register(client, "alice@example.com")
    bob = register(client, "bob@example.com")
    pair_users(client, alice, bob)
    source = send_message(
        client,
        bob,
        "今天会议拖得很久，我现在有点累，晚一点再聊可以吗？",
        "guidance-source-0001",
    )

    response = client.post(
        f"/api/v1/messages/{source['id']}/response-guidance",
        headers=headers(alice),
    )

    assert response.status_code == 200
    payload = response.json()
    assert payload["source_message_id"] == source["id"]
    assert set(payload["guidance"]) == {"empathy", "listening", "action"}
    assert len(set(payload["guidance"].values())) == 3
    assert all(isinstance(value, str) and value.strip() for value in payload["guidance"].values())
    assert payload["context"]["observations"]
    assert payload["context"]["guesses"]
    assert all(marker in " ".join(payload["context"]["guesses"]) for marker in ("不确定",))
    assert "couple_id" not in payload


def test_edited_draft_can_be_checked_privately(
    auth_runtime: tuple[TestClient, sessionmaker[Session]],
) -> None:
    client, _session_factory = auth_runtime
    alice = register(client, "alice@example.com")
    bob = register(client, "bob@example.com")
    pair_users(client, alice, bob)
    source = send_message(
        client,
        bob,
        "今天有点累，想晚一点再聊。",
        "guidance-check-source-0001",
    )

    response = client.post(
        f"/api/v1/messages/{source['id']}/response-guidance/check",
        headers=headers(alice),
        json={
            "draft": (
                "听起来你今天真的很累。我不确定是不是会议让你最累；"
                "如果你愿意，晚一点告诉我什么时候方便继续聊？"
            )
        },
    )

    assert response.status_code == 200
    assert response.json() == {
        "emotion_acknowledged": True,
        "facts_and_guesses_distinguished": True,
        "clear_next_step": True,
    }


def test_draft_check_reports_missing_parts_without_scoring_the_relationship(
    auth_runtime: tuple[TestClient, sessionmaker[Session]],
) -> None:
    client, _session_factory = auth_runtime
    alice = register(client, "alice@example.com")
    bob = register(client, "bob@example.com")
    pair_users(client, alice, bob)
    source = send_message(
        client,
        bob,
        "我现在不太想说话。",
        "guidance-check-missing-source",
    )

    response = client.post(
        f"/api/v1/messages/{source['id']}/response-guidance/check",
        headers=headers(alice),
        json={"draft": "你就是不想理我。"},
    )

    assert response.status_code == 200
    assert response.json() == {
        "emotion_acknowledged": False,
        "facts_and_guesses_distinguished": False,
        "clear_next_step": False,
    }
    assert "score" not in response.text
    assert "relationship" not in response.text


def test_own_message_cannot_request_response_guidance(
    auth_runtime: tuple[TestClient, sessionmaker[Session]],
) -> None:
    client, _session_factory = auth_runtime
    alice = register(client, "alice@example.com")
    bob = register(client, "bob@example.com")
    pair_users(client, alice, bob)
    own_message = send_message(
        client,
        alice,
        "这是我自己发送的消息。",
        "guidance-own-message-source",
    )

    response = client.post(
        f"/api/v1/messages/{own_message['id']}/response-guidance",
        headers=headers(alice),
    )

    assert response.status_code == 422
    assert response.json()["error"]["code"] == "response_guidance_requires_received_message"


def test_provider_output_claiming_partner_hidden_intent_is_rejected(
    auth_runtime: tuple[TestClient, sessionmaker[Session]],
) -> None:
    client, _session_factory = auth_runtime
    alice = register(client, "alice@example.com")
    bob = register(client, "bob@example.com")
    pair_users(client, alice, bob)
    source = send_message(
        client,
        bob,
        "我晚一点再回复你。",
        "guidance-hidden-intent-source",
    )

    class HiddenIntentProvider:
        def build_response_guidance(self, _received_text: str):
            return {
                "guidance": {
                    "empathy": "我听到你晚一点会回复。",
                    "listening": "你现在愿意继续说吗？",
                    "action": "我们晚一点再聊。",
                },
                "context": {
                    "observations": ["我可能知道，他就是故意冷落你。"],
                    "guesses": ["我不确定对方为什么晚一点回复。"],
                },
            }

        def check_response_draft(self, _draft: str):
            raise AssertionError("draft check should not run")

    client.app.state.response_guidance_provider = HiddenIntentProvider()
    response = client.post(
        f"/api/v1/messages/{source['id']}/response-guidance",
        headers=headers(alice),
    )

    assert response.status_code == 502
    assert response.json()["error"]["code"] == "guidance_failed"
