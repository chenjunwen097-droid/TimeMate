from datetime import UTC, datetime

from app.models import StatusCard
from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session, sessionmaker


def register(client: TestClient, email: str, nickname: str | None = None) -> dict:
    body = {"email": email, "password": "correct horse battery staple"}
    if nickname is not None:
        body["nickname"] = nickname
    response = client.post(
        "/api/v1/auth/register",
        json=body,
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


def test_published_status_is_visible_to_both_partners_and_archived_as_memory(
    auth_runtime: tuple[TestClient, sessionmaker[Session]],
) -> None:
    client, _session_factory = auth_runtime
    alice = register(client, "alice@example.com", nickname="阿梨")
    bob = register(client, "bob@example.com")
    pair_users(client, alice, bob)
    published_at = datetime(2026, 11, 16, 10, 0, tzinfo=UTC)
    client.app.state.status_card_clock = lambda: published_at

    published = client.post(
        "/api/v1/status-cards",
        headers=headers(alice),
        json={
            "emotion": "missing",
            "note": "今天有点想你。",
            "has_photo": True,
        },
    )
    alice_view = client.get(
        "/api/v1/status-cards",
        headers=headers(alice),
    )
    bob_view = client.get(
        "/api/v1/status-cards",
        headers=headers(bob),
    )

    assert published.status_code == 201
    card = published.json()
    assert card["owner_id"] == alice["user"]["id"]
    assert card["owner_name"] == "阿梨"
    assert card["owner_avatar_key"] == "lavender"
    assert card["expires_at"] == "2026-11-18T10:00:00Z"
    assert alice_view.json()["mine"] == card
    assert alice_view.json()["partner"] is None
    assert alice_view.json()["memories"] == [card]
    assert bob_view.json()["mine"] is None
    assert bob_view.json()["partner"] == card
    assert bob_view.json()["memories"] == [card]


def test_replacement_becomes_the_only_active_status_and_history_is_preserved(
    auth_runtime: tuple[TestClient, sessionmaker[Session]],
) -> None:
    client, _session_factory = auth_runtime
    alice = register(client, "alice@example.com")
    bob = register(client, "bob@example.com")
    pair_users(client, alice, bob)
    first_time = datetime(2026, 11, 16, 10, 0, tzinfo=UTC)
    client.app.state.status_card_clock = lambda: first_time
    first = client.post(
        "/api/v1/status-cards",
        headers=headers(alice),
        json={"emotion": "tired", "note": "先休息一下。"},
    ).json()

    second_time = datetime(2026, 11, 16, 12, 0, tzinfo=UTC)
    client.app.state.status_card_clock = lambda: second_time
    second = client.post(
        "/api/v1/status-cards",
        headers=headers(alice),
        json={"emotion": "calm", "note": "现在好多了。"},
    ).json()
    bob_view = client.get(
        "/api/v1/status-cards",
        headers=headers(bob),
    ).json()

    assert bob_view["partner"] == second
    assert [card["id"] for card in bob_view["memories"]] == [
        second["id"],
        first["id"],
    ]


def test_expiry_hides_the_active_card_but_keeps_the_memory_copy(
    auth_runtime: tuple[TestClient, sessionmaker[Session]],
) -> None:
    client, session_factory = auth_runtime
    alice = register(client, "alice@example.com")
    bob = register(client, "bob@example.com")
    pair_users(client, alice, bob)
    now = datetime(2026, 11, 16, 10, 0, tzinfo=UTC)
    client.app.state.status_card_clock = lambda: now
    card = client.post(
        "/api/v1/status-cards",
        headers=headers(alice),
        json={"emotion": "sad", "note": "今天不太容易。"},
    ).json()

    with session_factory() as session:
        record = session.scalar(select(StatusCard).where(StatusCard.id == card["id"]))
        assert record is not None
        record.expires_at = datetime(2026, 11, 16, 9, 0, tzinfo=UTC)
        session.commit()

    bob_view = client.get(
        "/api/v1/status-cards",
        headers=headers(bob),
    ).json()

    assert bob_view["partner"] is None
    assert bob_view["memories"][0]["id"] == card["id"]


def test_status_cards_do_not_cross_couple_boundaries(
    auth_runtime: tuple[TestClient, sessionmaker[Session]],
) -> None:
    client, _session_factory = auth_runtime
    alice = register(client, "alice@example.com")
    bob = register(client, "bob@example.com")
    charlie = register(client, "charlie@example.com")
    dave = register(client, "dave@example.com")
    pair_users(client, alice, bob)
    pair_users(client, charlie, dave)

    client.post(
        "/api/v1/status-cards",
        headers=headers(alice),
        json={"emotion": "joy", "note": "今天是好天气。"},
    )
    other_couple = client.get(
        "/api/v1/status-cards",
        headers=headers(charlie),
    )

    assert other_couple.status_code == 200
    assert other_couple.json() == {
        "mine": None,
        "partner": None,
        "memories": [],
    }


def test_either_partner_can_remove_the_memory_copy_without_deleting_the_source(
    auth_runtime: tuple[TestClient, sessionmaker[Session]],
) -> None:
    client, _session_factory = auth_runtime
    alice = register(client, "alice@example.com")
    bob = register(client, "bob@example.com")
    pair_users(client, alice, bob)
    card = client.post(
        "/api/v1/status-cards",
        headers=headers(alice),
        json={"emotion": "missing", "note": "今天想早点见到你。"},
    ).json()

    removed = client.delete(
        f"/api/v1/status-cards/memories/{card['id']}",
        headers=headers(bob),
    )
    bob_view = client.get(
        "/api/v1/status-cards",
        headers=headers(bob),
    ).json()

    assert removed.status_code == 204
    assert bob_view["partner"] == card
    assert bob_view["memories"] == []


def test_owner_can_cancel_active_status_without_removing_common_memory(
    auth_runtime: tuple[TestClient, sessionmaker[Session]],
) -> None:
    client, _session_factory = auth_runtime
    alice = register(client, "alice@example.com")
    bob = register(client, "bob@example.com")
    pair_users(client, alice, bob)
    card = client.post(
        "/api/v1/status-cards",
        headers=headers(alice),
        json={"emotion": "calm", "note": "晚风很舒服。"},
    ).json()

    bob_attempt = client.delete(
        "/api/v1/status-cards/active",
        headers=headers(bob),
    )
    assert bob_attempt.status_code == 204
    assert client.get("/api/v1/status-cards", headers=headers(bob)).json()["partner"] == card

    alice_cancel = client.delete(
        "/api/v1/status-cards/active",
        headers=headers(alice),
    )
    assert alice_cancel.status_code == 204

    alice_view = client.get("/api/v1/status-cards", headers=headers(alice)).json()
    bob_view = client.get("/api/v1/status-cards", headers=headers(bob)).json()
    bob_memories = client.get("/api/v1/common-memories", headers=headers(bob)).json()

    assert alice_view["mine"] is None
    assert bob_view["partner"] is None
    assert [item["id"] for item in alice_view["memories"]] == [card["id"]]
    assert [item["id"] for item in bob_view["memories"]] == [card["id"]]
    assert [item["source_id"] for item in bob_memories["items"]] == [card["id"]]


def test_expanded_v2_1_status_card_emotions_are_accepted(
    auth_runtime: tuple[TestClient, sessionmaker[Session]],
) -> None:
    client, _session_factory = auth_runtime
    alice = register(client, "alice@example.com")
    bob = register(client, "bob@example.com")
    pair_users(client, alice, bob)

    for emotion in ("excited", "expecting", "cozy", "heartbroken", "confused"):
        resp = client.post(
            "/api/v1/status-cards",
            headers=headers(alice),
            json={"emotion": emotion, "note": f"mood {emotion}"},
        )
        assert resp.status_code == 201
        assert resp.json()["emotion"] == emotion
