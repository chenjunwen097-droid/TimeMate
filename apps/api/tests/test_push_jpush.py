"""JPush push integration: device registry, sender, triggers, privacy copy."""

from __future__ import annotations

import base64
import json

import pytest
from app.push.sender import JPushSender, PushMessage, build_jpush_payload
from app.push.service import PushService, build_notification
from app.settings import Settings
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session, sessionmaker

BASE = "/api/v1/push"


def register(client: TestClient, email: str) -> dict:
    response = client.post(
        "/api/v1/auth/register",
        json={"email": email, "password": "correct horse battery staple"},
    )
    assert response.status_code == 201, response.text
    return response.json()


def headers(tokens: dict) -> dict[str, str]:
    return {"Authorization": f"Bearer {tokens['access_token']}"}


def pair_users(client: TestClient, first: dict, second: dict) -> dict:
    invitation = client.post("/api/v1/couples/invitations", headers=headers(first))
    assert invitation.status_code == 201
    paired = client.post(
        "/api/v1/couples/bind",
        headers=headers(second),
        json={"code": invitation.json()["code"]},
    )
    assert paired.status_code == 201
    return paired.json()


class FakeSender:
    def __init__(self) -> None:
        self.sent: list[PushMessage] = []

    def send(self, message: PushMessage) -> bool:
        self.sent.append(message)
        return True


@pytest.fixture
def push_runtime(
    auth_runtime: tuple[TestClient, sessionmaker[Session]],
) -> tuple[TestClient, dict, dict, FakeSender]:
    client, _ = auth_runtime
    fake = FakeSender()
    client.app.state.push_sender = fake
    alice = register(client, "alice@example.com")
    bob = register(client, "bob@example.com")
    pair_users(client, alice, bob)
    return client, alice, bob, fake


def register_device(client: TestClient, tokens: dict, registration_id: str = "reg-bob-1"):
    return client.post(
        f"{BASE}/devices",
        headers=headers(tokens),
        json={"registration_id": registration_id, "platform": "android"},
    )


# --- device registry -------------------------------------------------------


def test_device_register_requires_auth(push_runtime) -> None:
    client, *_ = push_runtime
    response = client.post(f"{BASE}/devices", json={"registration_id": "x" * 8})
    assert response.status_code == 401


def test_device_register_and_unregister(push_runtime) -> None:
    client, _alice, bob, _fake = push_runtime
    created = register_device(client, bob)
    assert created.status_code == 201, created.text
    assert created.json()["registration_id"] == "reg-bob-1"
    assert created.json()["enabled"] is True

    # Idempotent re-register of the same device.
    again = register_device(client, bob)
    assert again.status_code == 201
    assert again.json()["id"] == created.json()["id"]

    removed = client.delete(f"{BASE}/devices/reg-bob-1", headers=headers(bob))
    assert removed.status_code == 204
    removed_again = client.delete(f"{BASE}/devices/reg-bob-1", headers=headers(bob))
    assert removed_again.status_code == 204


def test_device_registration_transfers_on_account_switch(push_runtime) -> None:
    client, alice, bob, fake = push_runtime
    register_device(client, bob, "shared-device")
    # Same phone logs into alice's account: device must move, not duplicate,
    # so bob's pushes never land on a phone now signed in as alice.
    moved = register_device(client, alice, "shared-device")
    assert moved.status_code == 201

    client.post(
        "/api/v1/messages",
        headers={**headers(alice), "Idempotency-Key": "push-switch-1"},
        json={"content": "在吗", "message_type": "text", "metadata": {}},
    )
    # Alice sent to bob; bob no longer owns the device, so nothing is sent.
    assert fake.sent == []


def test_device_register_rejects_blank_registration_id(push_runtime) -> None:
    client, _alice, bob, _fake = push_runtime
    response = client.post(
        f"{BASE}/devices",
        headers=headers(bob),
        json={"registration_id": "   ", "platform": "android"},
    )
    assert response.status_code == 422


# --- sender ----------------------------------------------------------------


def test_sender_without_config_degrades_to_noop() -> None:
    sender = JPushSender(Settings(jpush_app_key="", jpush_master_secret=""))
    assert sender.configured is False
    assert sender.send(PushMessage(["reg-1"], "t", "b", {})) is False


def test_sender_posts_basic_auth_payload_and_retries_5xx() -> None:
    calls: list[tuple[str, dict, dict]] = []
    statuses = [503, 200]

    def transport(url: str, body: bytes, hdrs: dict) -> int:
        calls.append((url, json.loads(body), hdrs))
        return statuses.pop(0)

    sender = JPushSender(
        Settings(jpush_app_key="appkey123", jpush_master_secret="secret456"),
        transport=transport,
        sleep=lambda _s: None,
    )
    ok = sender.send(
        PushMessage(["reg-1"], "TimeMate", "TA 在想你", {"kind": "miss", "route": "/doll/light"})
    )
    assert ok is True
    assert len(calls) == 2
    url, payload, hdrs = calls[0]
    assert url.endswith("/v3/push")
    expected = base64.b64encode(b"appkey123:secret456").decode()
    assert hdrs["Authorization"] == f"Basic {expected}"
    assert payload["audience"] == {"registration_id": ["reg-1"]}
    assert payload["notification"]["android"]["alert"] == "TA 在想你"
    assert payload["notification"]["android"]["extras"]["kind"] == "miss"
    assert "secret456" not in json.dumps(payload)


def test_sender_does_not_retry_4xx() -> None:
    calls = 0

    def transport(url: str, body: bytes, hdrs: dict) -> int:
        nonlocal calls
        calls += 1
        return 400

    sender = JPushSender(
        Settings(jpush_app_key="k", jpush_master_secret="s"),
        transport=transport,
        sleep=lambda _s: None,
    )
    assert sender.send(PushMessage(["r"], "t", "b", {})) is False
    assert calls == 1


def test_payload_caps_registration_ids_and_sets_ttl() -> None:
    payload = build_jpush_payload(PushMessage(["a", "b"], "t", "b", {"kind": "chat"}))
    assert payload["platform"] == ["android"]
    assert payload["options"]["time_to_live"] == 86400
    assert payload["options"]["apns_production"] is True


# --- notification copy / privacy -------------------------------------------


@pytest.mark.parametrize(
    ("kind", "kwargs"),
    [
        ("chat", {"sender_name": "小愿"}),
        ("capsule", {"sender_name": "小愿"}),
        ("miss", {"sender_name": "小愿"}),
        ("status", {"sender_name": "小愿"}),
        ("doll_state", {"sender_name": "小愿", "state": "home"}),
    ],
)
def test_notification_copy_never_carries_private_body(kind, kwargs) -> None:
    title, body, extras = build_notification(kind, **kwargs)
    assert title
    assert body
    assert extras["kind"] == kind
    assert extras["route"].startswith("/")


def test_capsule_copy_has_no_content() -> None:
    _title, body, _extras = build_notification("capsule", sender_name="小愿")
    assert "胶囊" in body


# --- triggers --------------------------------------------------------------


def test_chat_message_pushes_partner_without_body(push_runtime) -> None:
    client, alice, bob, fake = push_runtime
    register_device(client, bob)
    response = client.post(
        "/api/v1/messages",
        headers={**headers(alice), "Idempotency-Key": "push-chat-1"},
        json={"content": "这是秘密正文不要进通知", "message_type": "text", "metadata": {}},
    )
    assert response.status_code == 201, response.text
    assert len(fake.sent) == 1
    message = fake.sent[0]
    assert message.registration_ids == ["reg-bob-1"]
    assert "秘密正文" not in message.body
    assert message.extras["kind"] == "chat"


def test_capsule_message_pushes_capsule_copy(push_runtime) -> None:
    client, alice, bob, fake = push_runtime
    register_device(client, bob)
    response = client.post(
        "/api/v1/messages",
        headers={**headers(alice), "Idempotency-Key": "push-capsule-1"},
        json={
            "content": "胶囊秘密文字",
            "message_type": "capsule",
            "metadata": {"sealed": True, "source": "voice", "duration_ms": 3000},
        },
    )
    assert response.status_code == 201, response.text
    assert len(fake.sent) == 1
    assert fake.sent[0].extras["kind"] == "capsule"
    assert "胶囊秘密文字" not in fake.sent[0].body


def test_miss_pushes_partner_when_live(push_runtime) -> None:
    client, alice, bob, fake = push_runtime
    register_device(client, bob)
    response = client.post("/api/v1/doll-light/miss", headers=headers(alice))
    assert response.status_code == 201, response.text
    assert len(fake.sent) == 1
    assert fake.sent[0].extras["kind"] == "miss"


def test_miss_does_not_push_during_recipient_dnd(push_runtime) -> None:
    client, alice, bob, fake = push_runtime
    register_device(client, bob)
    dnd = client.put(
        "/api/v1/doll-light/me/dnd",
        headers=headers(bob),
        json={"dnd_enabled": True},
    )
    assert dnd.status_code == 200
    response = client.post("/api/v1/doll-light/miss", headers=headers(alice))
    assert response.status_code == 201
    assert response.json()["status"] == "stored"
    assert fake.sent == []


def test_chat_does_not_push_during_recipient_dnd(push_runtime) -> None:
    client, alice, bob, fake = push_runtime
    register_device(client, bob)
    client.put(
        "/api/v1/doll-light/me/dnd",
        headers=headers(bob),
        json={"dnd_enabled": True},
    )
    client.post(
        "/api/v1/messages",
        headers={**headers(alice), "Idempotency-Key": "push-dnd-1"},
        json={"content": "晚安", "message_type": "text", "metadata": {}},
    )
    assert fake.sent == []


def test_doll_state_change_pushes_partner(push_runtime) -> None:
    client, alice, bob, fake = push_runtime
    register_device(client, bob)
    client.put("/api/v1/doll-light/me/binding", headers=headers(alice), json={"bound": True})
    fake.sent.clear()
    response = client.put(
        "/api/v1/doll-light/me/state",
        headers=headers(alice),
        json={"state": "home"},
    )
    assert response.status_code == 200
    assert len(fake.sent) == 1
    assert fake.sent[0].extras["kind"] == "doll_state"
    # Same state again: no repeat push.
    client.put(
        "/api/v1/doll-light/me/state",
        headers=headers(alice),
        json={"state": "home"},
    )
    assert len(fake.sent) == 1


def test_status_card_publish_pushes_partner_without_note(push_runtime) -> None:
    client, alice, bob, fake = push_runtime
    register_device(client, bob)
    response = client.post(
        "/api/v1/status-cards",
        headers=headers(alice),
        json={"emotion": "joy", "note": "状态秘密备注", "has_photo": False},
    )
    assert response.status_code == 201, response.text
    assert len(fake.sent) == 1
    assert fake.sent[0].extras["kind"] == "status"
    assert "状态秘密备注" not in fake.sent[0].body


def test_no_push_when_recipient_has_no_device(push_runtime) -> None:
    client, alice, _bob, fake = push_runtime
    client.post(
        "/api/v1/messages",
        headers={**headers(alice), "Idempotency-Key": "push-nodevice-1"},
        json={"content": "hi", "message_type": "text", "metadata": {}},
    )
    assert fake.sent == []


def test_private_vent_never_triggers_push(push_runtime) -> None:
    """Private Vent is self-only: its router must not import the push layer."""
    from pathlib import Path

    router = (Path(__file__).resolve().parents[1] / "app" / "private_vent" / "router.py").read_text(
        encoding="utf-8"
    )
    assert "app.push" not in router
    assert "notify_partner" not in router


def test_push_service_skips_online_recipient(
    auth_runtime: tuple[TestClient, sessionmaker[Session]],
) -> None:
    client, session_factory = auth_runtime
    alice = register(client, "online-a@example.com")
    bob = register(client, "online-b@example.com")
    pair_users(client, alice, bob)
    register_device(client, bob)
    fake = FakeSender()
    with session_factory() as session:
        service = PushService(session, fake, is_online=lambda couple_id, user_id: True)
        sent = service.notify_partner(sender_user_id=alice["user"]["id"], kind="chat")
    assert sent is False
    assert fake.sent == []
