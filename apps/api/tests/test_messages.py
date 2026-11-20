from datetime import datetime

from app.models import Message, MessageRead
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


def send_message(
    client: TestClient,
    tokens: dict,
    content: str,
    idempotency_key: str,
) -> dict:
    response = client.post(
        "/api/v1/messages",
        headers={**headers(tokens), "Idempotency-Key": idempotency_key},
        json={"content": content},
    )
    assert response.status_code == 201
    return response.json()


def test_send_message_is_non_empty_and_idempotent(
    auth_runtime: tuple[TestClient, sessionmaker[Session]],
) -> None:
    client, session_factory = auth_runtime
    alice = register(client, "alice@example.com")
    bob = register(client, "bob@example.com")
    pair_users(client, alice, bob)

    first = send_message(client, alice, "  今天很想你。  ", "message-key-0001")
    replay = send_message(client, alice, "今天很想你。", "message-key-0001")

    assert first["content"] == "今天很想你。"
    assert first["message_type"] == "text"
    assert first["sender_id"] == alice["user"]["id"]
    assert replay["id"] == first["id"]
    with session_factory() as session:
        assert session.scalar(select(func.count()).select_from(Message)) == 1

    conflict = client.post(
        "/api/v1/messages",
        headers={**headers(alice), "Idempotency-Key": "message-key-0001"},
        json={"content": "不同的内容"},
    )
    assert conflict.status_code == 409
    assert conflict.json()["error"]["code"] == "idempotency_conflict"

    empty = client.post(
        "/api/v1/messages",
        headers={**headers(alice), "Idempotency-Key": "message-key-0002"},
        json={"content": "   "},
    )
    missing_key = client.post(
        "/api/v1/messages",
        headers=headers(alice),
        json={"content": "没有幂等键"},
    )
    assert empty.status_code == 422
    assert missing_key.status_code == 422


def test_both_members_list_chronological_pages_and_fetch_details(
    auth_runtime: tuple[TestClient, sessionmaker[Session]],
) -> None:
    client, _session_factory = auth_runtime
    alice = register(client, "alice@example.com")
    bob = register(client, "bob@example.com")
    couple = pair_users(client, alice, bob)
    sent = [
        send_message(
            client,
            alice if index % 2 == 0 else bob,
            f"第 {index} 条消息",
            f"page-message-{index}",
        )
        for index in range(1, 6)
    ]

    first_page = client.get(
        "/api/v1/messages?limit=2",
        headers=headers(alice),
    )
    bob_first_page = client.get(
        "/api/v1/messages?limit=2",
        headers=headers(bob),
    )

    assert first_page.status_code == 200
    assert bob_first_page.json() == first_page.json()
    assert [item["id"] for item in first_page.json()["items"]] == [
        sent[3]["id"],
        sent[4]["id"],
    ]
    assert first_page.json()["next_cursor"] == sent[3]["id"]

    second_page = client.get(
        f"/api/v1/messages?limit=2&cursor={first_page.json()['next_cursor']}",
        headers=headers(bob),
    )
    assert [item["id"] for item in second_page.json()["items"]] == [
        sent[1]["id"],
        sent[2]["id"],
    ]

    last_page = client.get(
        f"/api/v1/messages?limit=2&cursor={second_page.json()['next_cursor']}",
        headers=headers(alice),
    )
    assert [item["id"] for item in last_page.json()["items"]] == [sent[0]["id"]]
    assert last_page.json()["next_cursor"] is None

    detail = client.get(
        f"/api/v1/messages/{sent[0]['id']}",
        headers=headers(bob),
    )
    assert detail.status_code == 200
    assert detail.json()["couple_id"] == couple["id"]
    assert detail.json()["content"] == "第 1 条消息"


def test_read_event_records_reader_without_duplicate_events(
    auth_runtime: tuple[TestClient, sessionmaker[Session]],
) -> None:
    client, session_factory = auth_runtime
    alice = register(client, "alice@example.com")
    bob = register(client, "bob@example.com")
    pair_users(client, alice, bob)
    message = send_message(client, alice, "看到以后和我说一声。", "read-message-0001")

    first_read = client.post(
        f"/api/v1/messages/{message['id']}/read",
        headers=headers(bob),
    )
    second_read = client.post(
        f"/api/v1/messages/{message['id']}/read",
        headers=headers(bob),
    )

    assert first_read.status_code == 200
    assert first_read.json()["message_id"] == message["id"]
    assert first_read.json()["reader_id"] == bob["user"]["id"]
    first_read_at = datetime.fromisoformat(first_read.json()["read_at"].replace("Z", "+00:00"))
    second_read_at = datetime.fromisoformat(second_read.json()["read_at"].replace("Z", "+00:00"))
    assert second_read_at.replace(tzinfo=None) == first_read_at.replace(tzinfo=None)
    with session_factory() as session:
        assert session.scalar(select(func.count()).select_from(MessageRead)) == 1


def test_chat_summary_returns_latest_message_and_unread_count_for_each_viewer(
    auth_runtime: tuple[TestClient, sessionmaker[Session]],
) -> None:
    client, _session_factory = auth_runtime
    alice = register(client, "alice@example.com")
    bob = register(client, "bob@example.com")
    pair_users(client, alice, bob)

    empty = client.get("/api/v1/messages/summary", headers=headers(alice))
    first = send_message(client, alice, "第一条", "summary-message-0001")
    second = send_message(client, bob, "第二条", "summary-message-0002")
    third = send_message(client, alice, "第三条", "summary-message-0003")

    bob_summary = client.get("/api/v1/messages/summary", headers=headers(bob))
    alice_summary = client.get("/api/v1/messages/summary", headers=headers(alice))
    client.post(f"/api/v1/messages/{second['id']}/read", headers=headers(alice))
    alice_after_read = client.get(
        "/api/v1/messages/summary",
        headers=headers(alice),
    )

    assert empty.status_code == 200
    assert empty.json() == {"latest": None, "unread_count": 0}
    assert bob_summary.json()["latest"]["id"] == third["id"]
    assert bob_summary.json()["unread_count"] == 2
    assert alice_summary.json()["latest"]["id"] == third["id"]
    assert alice_summary.json()["unread_count"] == 1
    assert alice_after_read.json()["unread_count"] == 0
    assert first["id"] != second["id"] != third["id"]
