from datetime import UTC, datetime

from fastapi.testclient import TestClient
from sqlalchemy.orm import Session, sessionmaker


def register(client: TestClient, email: str, nickname: str) -> dict:
    response = client.post(
        "/api/v1/auth/register",
        json={
            "email": email,
            "password": "correct horse battery staple",
            "nickname": nickname,
        },
    )
    assert response.status_code == 201
    return response.json()


def headers(tokens: dict) -> dict[str, str]:
    return {"Authorization": f"Bearer {tokens['access_token']}"}


def pair_users(client: TestClient, first: dict, second: dict) -> None:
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


def send_capsule(
    client: TestClient,
    tokens: dict,
    content: str,
    idempotency_key: str,
) -> dict:
    response = client.post(
        "/api/v1/messages",
        headers={**headers(tokens), "Idempotency-Key": idempotency_key},
        json={
            "content": content,
            "message_type": "capsule",
            "metadata": {
                "emotion": "missing",
                "source": "voice",
                "duration_ms": 12_000,
            },
        },
    )
    assert response.status_code == 201
    return response.json()


def test_sent_capsule_is_a_partner_message_and_newest_shared_memory(
    auth_runtime: tuple[TestClient, sessionmaker[Session]],
) -> None:
    client, _session_factory = auth_runtime
    alice = register(client, "alice@example.com", "阿梨")
    bob = register(client, "bob@example.com", "小柏")
    pair_users(client, alice, bob)

    capsule = send_capsule(
        client,
        alice,
        "今天虽然很忙，但想到晚上可以听你说话，就觉得安心。",
        "capsule-memory-0001",
    )
    bob_messages = client.get("/api/v1/messages", headers=headers(bob)).json()
    bob_memories = client.get(
        "/api/v1/common-memories",
        headers=headers(bob),
    ).json()

    assert bob_messages["items"][-1]["id"] == capsule["id"]
    assert bob_messages["items"][-1]["message_type"] == "capsule"
    # Capsule secrecy: recipient sees meta info only until unsealing.
    assert bob_messages["items"][-1]["content"] == ""
    assert bob_messages["items"][-1]["capsule_sealed"] is True
    assert bob_memories["items"] == [
        {
            "id": f"capsule:{capsule['id']}",
            "source_id": capsule["id"],
            "kind": "capsule",
            "title": "阿梨的情感胶囊",
            "body": "",
            "owner_id": alice["user"]["id"],
            "owner_name": "阿梨",
            "owner_avatar_key": "lavender",
            "created_at": capsule["created_at"],
            "favorite": False,
            "has_photo": False,
            "media": {"duration_ms": 12_000},
            "capsule_opened": False,
            "capsule_opened_at": None,
            "capsule_archived": False,
        }
    ]


def test_common_memories_are_newest_first_and_filter_by_artifact_or_favorite(
    auth_runtime: tuple[TestClient, sessionmaker[Session]],
) -> None:
    client, _session_factory = auth_runtime
    alice = register(client, "alice@example.com", "阿梨")
    bob = register(client, "bob@example.com", "小柏")
    pair_users(client, alice, bob)

    first_time = datetime(2026, 11, 16, 10, 0, tzinfo=UTC)
    client.app.state.status_card_clock = lambda: first_time
    status = client.post(
        "/api/v1/status-cards",
        headers=headers(alice),
        json={"emotion": "calm", "note": "今天状态不错。", "has_photo": False},
    ).json()
    capsule = send_capsule(
        client,
        bob,
        "晚上想和你聊会儿天。",
        "capsule-filter-0001",
    )
    text = client.post(
        "/api/v1/messages",
        headers={**headers(alice), "Idempotency-Key": "favorite-message-0001"},
        json={"content": "不用每句话都有意义，知道你在就很好。"},
    ).json()
    favorited = client.patch(
        f"/api/v1/common-memories/message/{text['id']}/favorite",
        headers=headers(bob),
        json={"favorite": True},
    )

    all_memories = client.get(
        "/api/v1/common-memories",
        headers=headers(alice),
    ).json()["items"]
    status_memories = client.get(
        "/api/v1/common-memories?filter=status",
        headers=headers(bob),
    ).json()["items"]
    capsule_memories = client.get(
        "/api/v1/common-memories?filter=capsule",
        headers=headers(alice),
    ).json()["items"]
    favorite_memories = client.get(
        "/api/v1/common-memories?filter=favorite",
        headers=headers(alice),
    ).json()["items"]

    assert favorited.status_code == 200
    assert [item["id"] for item in all_memories] == [
        f"message:{text['id']}",
        f"capsule:{capsule['id']}",
        f"status:{status['id']}",
    ]
    assert [item["source_id"] for item in status_memories] == [status["id"]]
    assert [item["source_id"] for item in capsule_memories] == [capsule["id"]]
    assert [item["source_id"] for item in favorite_memories] == [text["id"]]
    assert favorite_memories[0]["favorite"] is True


def test_either_partner_can_remove_capsule_memory_without_recalling_chat(
    auth_runtime: tuple[TestClient, sessionmaker[Session]],
) -> None:
    client, _session_factory = auth_runtime
    alice = register(client, "alice@example.com", "阿梨")
    bob = register(client, "bob@example.com", "小柏")
    pair_users(client, alice, bob)
    capsule = send_capsule(
        client,
        alice,
        "谢谢你今天愿意听我说。",
        "capsule-remove-0001",
    )

    removed = client.delete(
        f"/api/v1/common-memories/capsule/{capsule['id']}",
        headers=headers(bob),
    )
    memories = client.get("/api/v1/common-memories", headers=headers(alice)).json()
    messages = client.get("/api/v1/messages", headers=headers(alice)).json()["items"]

    assert removed.status_code == 204
    assert memories == {"items": [], "next_cursor": None}
    assert [item["id"] for item in messages] == [capsule["id"]]


def test_common_memories_do_not_cross_couple_boundaries(
    auth_runtime: tuple[TestClient, sessionmaker[Session]],
) -> None:
    client, _session_factory = auth_runtime
    alice = register(client, "alice@example.com", "阿梨")
    bob = register(client, "bob@example.com", "小柏")
    charlie = register(client, "charlie@example.com", "阿青")
    dave = register(client, "dave@example.com", "小代")
    pair_users(client, alice, bob)
    pair_users(client, charlie, dave)
    send_capsule(
        client,
        alice,
        "只属于我们的回忆。",
        "capsule-boundary-0001",
    )

    other = client.get(
        "/api/v1/common-memories",
        headers=headers(charlie),
    )

    assert other.status_code == 200
    assert other.json() == {"items": [], "next_cursor": None}


def test_recalled_favorite_message_keeps_its_shared_memory_body(
    auth_runtime: tuple[TestClient, sessionmaker[Session]],
) -> None:
    client, _session_factory = auth_runtime
    alice = register(client, "alice@example.com", "阿梨")
    bob = register(client, "bob@example.com", "小柏")
    pair_users(client, alice, bob)
    message = client.post(
        "/api/v1/messages",
        headers={**headers(alice), "Idempotency-Key": "memory-recall-0001"},
        json={"content": "这句想一直留在共同回忆里。"},
    ).json()
    client.patch(
        f"/api/v1/messages/{message['id']}/favorite",
        headers=headers(bob),
        json={"favorite": True},
    )

    client.delete(
        f"/api/v1/messages/{message['id']}?scope=everyone",
        headers=headers(alice),
    )
    memories = client.get(
        "/api/v1/common-memories?filter=favorite",
        headers=headers(bob),
    ).json()["items"]

    assert memories[0]["source_id"] == message["id"]
    assert memories[0]["body"] == "这句想一直留在共同回忆里。"


def test_capsule_cannot_be_sent_without_a_voice_source(
    auth_runtime: tuple[TestClient, sessionmaker[Session]],
) -> None:
    client, _session_factory = auth_runtime
    alice = register(client, "alice@example.com", "阿梨")
    bob = register(client, "bob@example.com", "小柏")
    pair_users(client, alice, bob)

    response = client.post(
        "/api/v1/messages",
        headers={**headers(alice), "Idempotency-Key": "text-only-capsule-0001"},
        json={
            "content": "只有文字的情感胶囊",
            "message_type": "capsule",
            "metadata": {"emotion": "missing"},
        },
    )

    assert response.status_code == 422


class _FakeMediaStorage:
    def create_download_url(self, *, object_key: str) -> str:
        return f"http://media.test/download/{object_key}"


def test_common_memories_return_signed_media_urls_without_raw_object_keys(
    auth_runtime: tuple[TestClient, sessionmaker[Session]],
) -> None:
    client, _session_factory = auth_runtime
    client.app.state.media_storage = _FakeMediaStorage()
    alice = register(client, "alice@example.com", "阿梨")
    bob = register(client, "bob@example.com", "小柏")
    pair_users(client, alice, bob)
    couple_id = client.get("/api/v1/couples/me", headers=headers(alice)).json()["id"]

    status_key = f"shared-media/{couple_id}/status-sunset.jpg"
    card = client.post(
        "/api/v1/status-cards",
        headers=headers(alice),
        json={
            "emotion": "calm",
            "note": "傍晚散步。",
            "has_photo": True,
            "photo_object_key": status_key,
        },
    ).json()

    image_key = f"shared-media/{couple_id}/chat-photo.jpg"
    message = client.post(
        "/api/v1/messages",
        headers={**headers(alice), "Idempotency-Key": "memory-media-0001"},
        json={
            "message_type": "image",
            "metadata": {
                "object_key": image_key,
                "content_type": "image/jpeg",
                "file_name": "1000117608.jpg",
                "size_bytes": 1024,
            },
        },
    ).json()
    client.patch(
        f"/api/v1/messages/{message['id']}/favorite",
        headers=headers(bob),
        json={"favorite": True},
    )

    file_key = f"shared-media/{couple_id}/plan.pdf"
    file_message = client.post(
        "/api/v1/messages",
        headers={**headers(alice), "Idempotency-Key": "memory-media-0002"},
        json={
            "message_type": "file",
            "metadata": {
                "object_key": file_key,
                "content_type": "application/pdf",
                "file_name": "plan.pdf",
                "size_bytes": 2048,
            },
        },
    ).json()
    client.patch(
        f"/api/v1/messages/{file_message['id']}/favorite",
        headers=headers(bob),
        json={"favorite": True},
    )

    listed = client.get("/api/v1/common-memories", headers=headers(bob))
    assert listed.status_code == 200
    items = {item["id"]: item for item in listed.json()["items"]}

    status_memory = items[f"status:{card['id']}"]
    assert status_memory["media"] == {
        "emotion": "calm",
        "url": f"http://media.test/download/{status_key}",
    }
    assert "object_key" not in status_memory["media"]

    message_memory = items[f"message:{message['id']}"]
    assert message_memory["body"] == ""
    assert message_memory["media"]["url"] == f"http://media.test/download/{image_key}"
    assert "file_name" not in message_memory["media"]
    assert "object_key" not in message_memory["media"]

    file_memory = items[f"message:{file_message['id']}"]
    assert file_memory["body"] == "plan.pdf"
    assert file_memory["media"]["url"] == f"http://media.test/download/{file_key}"
    assert file_memory["media"]["file_name"] == "plan.pdf"
    assert "object_key" not in file_memory["media"]

    favorited = client.patch(
        f"/api/v1/common-memories/status/{card['id']}/favorite",
        headers=headers(bob),
        json={"favorite": True},
    )
    assert favorited.status_code == 200
    assert favorited.json()["media"] == {
        "emotion": "calm",
        "url": f"http://media.test/download/{status_key}",
    }
    assert "object_key" not in favorited.json()["media"]

    plain_status = client.post(
        "/api/v1/status-cards",
        headers=headers(bob),
        json={"emotion": "heartbroken", "note": "有点想抱抱。", "has_photo": False},
    ).json()
    plain_memories = client.get(
        "/api/v1/common-memories?filter=status",
        headers=headers(alice),
    ).json()["items"]
    by_source = {item["source_id"]: item for item in plain_memories}
    assert by_source[plain_status["id"]]["media"] == {"emotion": "heartbroken"}


def test_capsule_opened_archived_persist_with_weak_receipt(
    auth_runtime: tuple[TestClient, sessionmaker[Session]],
) -> None:
    client, _ = auth_runtime
    alice = register(client, "alice@example.com", "阿梨")
    bob = register(client, "bob@example.com", "小柏")
    pair_users(client, alice, bob)
    capsule = send_capsule(client, alice, "给你的胶囊", "capsule-state-0001")
    url = f"/api/v1/common-memories/capsule/{capsule['id']}/state"

    # Sender cannot mark own capsule opened (would forge the receipt).
    forged = client.patch(url, headers=headers(alice), json={"opened": True})
    assert forged.status_code == 403

    opened = client.patch(url, headers=headers(bob), json={"opened": True})
    assert opened.status_code == 200, opened.text
    body = opened.json()
    assert body["capsule_opened"] is True
    assert body["capsule_opened_at"] is not None  # recipient sees own open time
    assert body["capsule_archived"] is False

    # Idempotent: second open keeps the first timestamp.
    again = client.patch(url, headers=headers(bob), json={"opened": True}).json()
    assert again["capsule_opened_at"] == body["capsule_opened_at"]

    archived = client.patch(url, headers=headers(bob), json={"archived": True})
    assert archived.status_code == 200
    assert archived.json()["capsule_archived"] is True

    # Weak receipt: sender list shows state booleans but no exact open time.
    alice_items = client.get("/api/v1/common-memories", headers=headers(alice)).json()["items"]
    mine = next(i for i in alice_items if i["source_id"] == capsule["id"])
    assert mine["capsule_opened"] is True
    assert mine["capsule_archived"] is True
    assert mine["capsule_opened_at"] is None

    bob_items = client.get("/api/v1/common-memories", headers=headers(bob)).json()["items"]
    theirs = next(i for i in bob_items if i["source_id"] == capsule["id"])
    assert theirs["capsule_opened_at"] == body["capsule_opened_at"]
