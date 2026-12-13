from pathlib import Path

from alembic.config import Config as AlembicConfig
from alembic.script import ScriptDirectory
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session, sessionmaker

REPO_ROOT = Path(__file__).resolve().parents[3]


def _register(client: TestClient, email: str, nickname: str) -> dict:
    response = client.post(
        "/api/v1/auth/register",
        json={"email": email, "password": "correct horse battery staple", "nickname": nickname},
    )
    assert response.status_code == 201
    return response.json()


def _headers(tokens: dict) -> dict[str, str]:
    return {"Authorization": f"Bearer {tokens['access_token']}"}


def _pair(client: TestClient, first: dict, second: dict) -> None:
    inv = client.post("/api/v1/couples/invitations", headers=_headers(first))
    assert inv.status_code == 201
    bind = client.post(
        "/api/v1/couples/bind",
        headers=_headers(second),
        json={"code": inv.json()["code"]},
    )
    assert bind.status_code == 201


def test_private_diary_crud_and_partner_isolation(
    auth_runtime: tuple[TestClient, sessionmaker[Session]],
) -> None:
    client, _ = auth_runtime
    alice = _register(client, "diary-a@example.com", "阿梨")
    bob = _register(client, "diary-b@example.com", "阿博")
    _pair(client, alice, bob)

    created = client.post(
        "/api/v1/diaries",
        headers=_headers(alice),
        json={
            "entry_date": "2026-11-22",
            "title": "今晚的台灯",
            "mood": "想念",
            "content": "写一段只有我自己能看见的话。",
        },
    )
    assert created.status_code == 201
    diary = created.json()
    assert diary["entry_date"] == "2026-11-22"
    assert diary["title"] == "今晚的台灯"
    assert diary["mood"] == "想念"
    assert diary["content"] == "写一段只有我自己能看见的话。"

    alice_list = client.get("/api/v1/diaries", headers=_headers(alice))
    bob_list = client.get("/api/v1/diaries", headers=_headers(bob))
    assert alice_list.status_code == 200
    assert [item["id"] for item in alice_list.json()["items"]] == [diary["id"]]
    assert bob_list.status_code == 200
    assert bob_list.json()["items"] == []

    bob_patch = client.patch(
        f"/api/v1/diaries/{diary['id']}",
        headers=_headers(bob),
        json={"content": "越权修改"},
    )
    assert bob_patch.status_code == 404

    bob_delete = client.delete(f"/api/v1/diaries/{diary['id']}", headers=_headers(bob))
    assert bob_delete.status_code == 404

    updated = client.patch(
        f"/api/v1/diaries/{diary['id']}",
        headers=_headers(alice),
        json={"title": "夜深了", "mood": None, "content": "还是早点休息。"},
    )
    assert updated.status_code == 200
    assert updated.json()["title"] == "夜深了"
    assert updated.json()["mood"] is None
    assert updated.json()["content"] == "还是早点休息。"

    deleted = client.delete(f"/api/v1/diaries/{diary['id']}", headers=_headers(alice))
    assert deleted.status_code == 204
    assert client.get("/api/v1/diaries", headers=_headers(alice)).json()["items"] == []


def test_custom_avatar_upload_and_signed_urls_across_endpoints(
    auth_runtime: tuple[TestClient, sessionmaker[Session]],
) -> None:
    client, _ = auth_runtime
    alice = _register(client, "avatar-a@example.com", "阿梨")
    bob = _register(client, "avatar-b@example.com", "阿博")

    # Works even before pairing.
    target = client.post(
        "/api/v1/auth/me/avatar-upload",
        headers=_headers(alice),
        json={"content_type": "image/jpeg", "size_bytes": 2048, "file_name": "me.jpg"},
    )
    assert target.status_code == 200
    object_key = target.json()["object_key"]
    assert object_key.startswith(f"avatars/{alice['user']['id']}/")

    # Rejects object key belonging to a different user.
    hijack = client.patch(
        "/api/v1/auth/me",
        headers=_headers(bob),
        json={"avatar_object_key": object_key},
    )
    assert hijack.status_code == 422

    patched = client.patch(
        "/api/v1/auth/me",
        headers=_headers(alice),
        json={"avatar_object_key": object_key},
    )
    assert patched.status_code == 200
    assert patched.json()["avatar_url"]
    assert object_key in patched.json()["avatar_url"]

    _pair(client, alice, bob)
    couple_view = client.get("/api/v1/couples/me", headers=_headers(bob))
    assert couple_view.status_code == 200
    assert couple_view.json()["partner"]["avatar_url"]
    assert object_key in couple_view.json()["partner"]["avatar_url"]

    published = client.post(
        "/api/v1/status-cards",
        headers=_headers(alice),
        json={"emotion": "calm", "note": "头像也换好了"},
    )
    assert published.status_code == 201
    assert published.json()["owner_avatar_url"]
    assert object_key in published.json()["owner_avatar_url"]

    cleared = client.patch(
        "/api/v1/auth/me",
        headers=_headers(alice),
        json={"avatar_object_key": None},
    )
    assert cleared.status_code == 200
    assert cleared.json()["avatar_url"] is None


def test_capsule_voice_attachment_returns_signed_download_url(
    auth_runtime: tuple[TestClient, sessionmaker[Session]],
) -> None:
    client, _ = auth_runtime
    alice = _register(client, "cap-a@example.com", "阿梨")
    bob = _register(client, "cap-b@example.com", "阿博")
    _pair(client, alice, bob)

    upload = client.post(
        "/api/v1/media/uploads",
        headers=_headers(alice),
        json={
            "kind": "voice",
            "content_type": "audio/mp4",
            "size_bytes": 4096,
            "file_name": "cap.m4a",
        },
    )
    assert upload.status_code == 200
    voice_key = upload.json()["object_key"]

    sent = client.post(
        "/api/v1/messages",
        headers={**_headers(alice), "Idempotency-Key": "capsule-voice-test-1"},
        json={
            "content": "晚安，照顾好自己。",
            "message_type": "capsule",
            "metadata": {
                "emotion": "missing",
                "source": "voice",
                "duration_ms": 6000,
                "object_key": voice_key,
            },
        },
    )
    assert sent.status_code == 201
    meta = sent.json()["metadata"]
    assert "object_key" not in meta
    assert voice_key in meta["url"]

    # Capsule secrecy: recipient list is sealed (no voice URL) until unseal.
    listed = client.get("/api/v1/messages", headers=_headers(bob))
    assert listed.status_code == 200
    last = listed.json()["items"][-1]
    assert last["message_type"] == "capsule"
    assert last["capsule_sealed"] is True
    assert "url" not in last["metadata"]
    opened = client.post(f"/api/v1/messages/{last['id']}/capsule/open", headers=_headers(bob))
    assert opened.status_code == 200
    assert voice_key in opened.json()["metadata"]["url"]


def test_alembic_0016_head_is_single() -> None:
    alembic_cfg = AlembicConfig(str(REPO_ROOT / "apps" / "api" / "alembic.ini"))
    alembic_cfg.set_main_option("script_location", str(REPO_ROOT / "apps" / "api" / "alembic"))
    script = ScriptDirectory.from_config(alembic_cfg)
    heads = script.get_heads()
    assert heads == ["0025_mamai_client_request"]
