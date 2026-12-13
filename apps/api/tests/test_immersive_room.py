from __future__ import annotations

import io
from pathlib import Path

from alembic.config import Config as AlembicConfig
from alembic.script import ScriptDirectory
from app.room.negative import ensure_negative_object_key, render_film_negative_webp
from app.storage.private_audio import PresignedUpload
from fastapi.testclient import TestClient
from PIL import Image
from sqlalchemy.orm import Session, sessionmaker

REPO_ROOT = Path(__file__).resolve().parents[3]


class _FakeMediaStorage:
    def __init__(self) -> None:
        self.blobs: dict[str, bytes] = {}

    def create_upload_target(
        self,
        *,
        object_key: str,
        content_type: str,
        size_bytes: int,
    ) -> PresignedUpload:
        return PresignedUpload(
            url=f"https://storage.local/upload/{object_key}",
            headers={"Content-Type": content_type},
        )

    def create_download_url(self, *, object_key: str) -> str:
        return f"https://storage.local/download/{object_key}"

    def object_exists(self, *, object_key: str) -> bool:
        return object_key in self.blobs

    def get_bytes(self, *, object_key: str) -> bytes | None:
        return self.blobs.get(object_key)

    def put_bytes(self, *, object_key: str, data: bytes, content_type: str) -> bool:
        self.blobs[object_key] = data
        return True


def _sample_jpeg_bytes() -> bytes:
    img = Image.new("RGB", (120, 80), color=(40, 110, 210))
    buf = io.BytesIO()
    img.save(buf, format="JPEG", quality=90)
    return buf.getvalue()


def _register(client: TestClient, email: str, nickname: str) -> dict:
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


def _headers(tokens: dict) -> dict[str, str]:
    return {"Authorization": f"Bearer {tokens['access_token']}"}


def _pair(client: TestClient, first: dict, second: dict) -> str:
    inv = client.post("/api/v1/couples/invitations", headers=_headers(first))
    assert inv.status_code == 201
    bind = client.post(
        "/api/v1/couples/bind",
        headers=_headers(second),
        json={"code": inv.json()["code"]},
    )
    assert bind.status_code == 201
    return bind.json()["id"]


def test_solo_user_can_enter_room_without_pairing(
    auth_runtime: tuple[TestClient, sessionmaker[Session]],
) -> None:
    client, _ = auth_runtime
    solo = _register(client, "room-solo@example.com", "小独")
    res = client.get("/api/v1/room/state", headers=_headers(solo))
    assert res.status_code == 200
    body = res.json()
    assert body["paired"] is False
    assert body["atmosphere"] == "auto"
    assert body["partner_in_room"] is False
    assert body["prints"] == []
    assert body["film_rolls"] == []


def test_paired_room_atmosphere_lamp_prints_and_unlinking_cutoff(
    auth_runtime: tuple[TestClient, sessionmaker[Session]],
) -> None:
    client, _ = auth_runtime
    fake_storage = _FakeMediaStorage()
    client.app.state.media_storage = fake_storage  # type: ignore[attr-defined]

    alice = _register(client, "room-a@example.com", "阿梨")
    bob = _register(client, "room-b@example.com", "阿博")
    couple_id = _pair(client, alice, bob)
    demo_key = f"shared-media/{couple_id}/demo-photo.jpg"
    fake_storage.blobs[demo_key] = _sample_jpeg_bytes()

    # Publish a status card with a photo so it appears in the film rolls
    card_res = client.post(
        "/api/v1/status-cards",
        headers=_headers(alice),
        json={
            "emotion": "missing",
            "note": "傍晚窗外的橘粉色云",
            "has_photo": True,
            "photo_object_key": demo_key,
        },
    )
    assert card_res.status_code == 201
    card_id = card_res.json()["id"]

    # Switch atmosphere to sunset_blush and verify partner sees it
    atmo_res = client.patch(
        "/api/v1/room/atmosphere",
        headers=_headers(alice),
        json={"atmosphere": "sunset_blush"},
    )
    assert atmo_res.status_code == 200
    assert atmo_res.json()["atmosphere"] == "sunset_blush"

    # Also verify sunny_afternoon is accepted
    day_res = client.patch(
        "/api/v1/room/atmosphere",
        headers=_headers(bob),
        json={"atmosphere": "sunny_afternoon"},
    )
    assert day_res.status_code == 200
    assert day_res.json()["atmosphere"] == "sunny_afternoon"

    # Tap lamp resonance
    tap_res = client.post("/api/v1/room/lamp-tap", headers=_headers(alice))
    assert tap_res.status_code == 200
    assert tap_res.json()["lamp_lit_by_user_id"] == alice["user"]["id"]
    assert tap_res.json()["lamp_lit_by_nickname"] == "阿梨"

    # Partner reads room state -> sees film roll with generated negative URL!
    bob_state = client.get("/api/v1/room/state", headers=_headers(bob))
    assert bob_state.status_code == 200
    state_json = bob_state.json()
    assert state_json["paired"] is True
    assert state_json["atmosphere"] == "sunny_afternoon"
    assert state_json["lamp_lit_by_nickname"] == "阿梨"
    assert len(state_json["film_rolls"]) == 1
    frame = state_json["film_rolls"][0]["frames"][0]
    assert frame["source_id"] == card_id
    assert frame["negative_url"] is not None
    assert "room-negatives/" in frame["negative_url"]

    # Develop print onto the Darkroom Photo Wall
    print_res = client.post(
        "/api/v1/room/darkroom/prints",
        headers=_headers(bob),
        json={
            "source_type": "status_card",
            "source_id": card_id,
            "photo_object_key": demo_key,
            "caption": "傍晚窗外的橘粉色云",
            "mood_key": "missing",
            "captured_date": "2026-11-26",
        },
    )
    assert print_res.status_code == 201
    print_id = print_res.json()["id"]
    assert print_res.json()["wall_slot_index"] == 0

    # Delete print from wall -> original status card remains intact!
    del_res = client.delete(f"/api/v1/room/darkroom/prints/{print_id}", headers=_headers(alice))
    assert del_res.status_code == 204
    cards_after = client.get("/api/v1/status-cards", headers=_headers(alice))
    assert cards_after.status_code == 200
    assert cards_after.json()["mine"]["id"] == card_id

    # Unlinking immediately cuts off shared room state (ADR-0006)
    unlink_res = client.delete("/api/v1/couples/me", headers=_headers(alice))
    assert unlink_res.status_code == 204
    after_unlink = client.get("/api/v1/room/state", headers=_headers(alice))
    assert after_unlink.status_code == 200
    assert after_unlink.json()["paired"] is False
    assert after_unlink.json()["prints"] == []


def test_room_copresence_websocket_and_privacy_opt_out(
    auth_runtime: tuple[TestClient, sessionmaker[Session]],
) -> None:
    client, _ = auth_runtime
    alice = _register(client, "room-ws-a@example.com", "阿梨")
    bob = _register(client, "room-ws-b@example.com", "阿博")
    couple_id = _pair(client, alice, bob)

    with client.websocket_connect(
        f"/api/v1/room/live/{couple_id}",
        headers=_headers(alice),
    ) as ws_alice:
        first_event = ws_alice.receive_json()
        assert first_event == {"type": "room.copresence", "data": {"partner_in_room": False}}

        with client.websocket_connect(
            f"/api/v1/room/live/{couple_id}",
            headers=_headers(bob),
        ) as ws_bob:
            assert ws_alice.receive_json() == {
                "type": "room.copresence",
                "data": {"partner_in_room": True},
            }
            assert ws_bob.receive_json() == {
                "type": "room.copresence",
                "data": {"partner_in_room": True},
            }

            # Alice opts out of co-presence -> immediately clears!
            pref_res = client.patch(
                "/api/v1/room/preferences",
                headers=_headers(alice),
                json={"room_copresence_enabled": False},
            )
            assert pref_res.status_code == 200
            assert pref_res.json()["room_copresence_enabled"] is False
            assert ws_bob.receive_json() == {
                "type": "room.copresence",
                "data": {"partner_in_room": False},
            }


def test_pillow_film_negative_renderer_and_alembic_head() -> None:
    webp_bytes = render_film_negative_webp(_sample_jpeg_bytes())
    assert len(webp_bytes) > 100
    with Image.open(io.BytesIO(webp_bytes)) as img:
        assert img.format == "WEBP"
        # Inverted blue (40,110,210) -> warm orange-amber high R > B
        r, g, b = img.getpixel((10, 10))
        assert r > b

    storage = _FakeMediaStorage()
    storage.blobs["photos/sample.jpg"] = _sample_jpeg_bytes()
    key1 = ensure_negative_object_key(storage, "photos/sample.jpg")
    key2 = ensure_negative_object_key(storage, "photos/sample.jpg")
    assert key1 is not None and key1 == key2

    alembic_cfg = AlembicConfig(str(REPO_ROOT / "apps" / "api" / "alembic.ini"))
    alembic_cfg.set_main_option("script_location", str(REPO_ROOT / "apps" / "api" / "alembic"))
    heads = ScriptDirectory.from_config(alembic_cfg).get_heads()
    assert heads == ["0021_doll_light_tables"]
