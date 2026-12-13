import re
from datetime import UTC, datetime, timedelta

from app.models import Couple, CoupleInvitation, CoupleMember
from fastapi.testclient import TestClient
from sqlalchemy import func, select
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


def create_invitation(client: TestClient, tokens: dict) -> dict:
    response = client.post("/api/v1/couples/invitations", headers=headers(tokens))
    assert response.status_code == 201
    return response.json()


def error_code(response) -> str:
    return response.json()["error"]["code"]


def test_unpaired_user_can_only_have_one_active_invitation(
    auth_runtime: tuple[TestClient, sessionmaker[Session]],
) -> None:
    client, session_factory = auth_runtime
    alice = register(client, "alice@example.com")

    invitation = create_invitation(client, alice)

    assert re.fullmatch(r"\d{6}", invitation["code"])
    created_at = datetime.fromisoformat(invitation["created_at"].replace("Z", "+00:00"))
    expires_at = datetime.fromisoformat(invitation["expires_at"].replace("Z", "+00:00"))
    assert expires_at - created_at == timedelta(hours=24)

    duplicate = client.post("/api/v1/couples/invitations", headers=headers(alice))

    assert duplicate.status_code == 409
    assert error_code(duplicate) == "invitation_already_active"
    with session_factory() as session:
        stored = session.scalar(select(CoupleInvitation))
        invitation_count = session.scalar(select(func.count()).select_from(CoupleInvitation))
    assert stored is not None
    assert stored.code_hash != invitation["code"]
    assert invitation_count == 1


def test_unpaired_user_can_view_the_current_active_invitation_again(
    auth_runtime: tuple[TestClient, sessionmaker[Session]],
) -> None:
    client, _session_factory = auth_runtime
    alice = register(client, "alice@example.com")
    created = create_invitation(client, alice)

    response = client.get(
        "/api/v1/couples/invitations/active",
        headers=headers(alice),
    )

    assert response.status_code == 200
    assert response.json()["id"] == created["id"]
    assert response.json()["code"] == created["code"]
    active_expiry = datetime.fromisoformat(response.json()["expires_at"].replace("Z", "+00:00"))
    created_expiry = datetime.fromisoformat(created["expires_at"].replace("Z", "+00:00"))
    assert active_expiry.replace(tzinfo=None) == created_expiry.replace(tzinfo=None)


def test_different_unpaired_user_redeems_invitation_once_and_can_lookup_couple(
    auth_runtime: tuple[TestClient, sessionmaker[Session]],
) -> None:
    client, session_factory = auth_runtime
    alice = register(client, "alice@example.com")
    bob = register(client, "bob@example.com")
    charlie = register(client, "charlie@example.com")
    invitation = create_invitation(client, alice)

    paired = client.post(
        "/api/v1/couples/bind",
        headers=headers(bob),
        json={"code": invitation["code"]},
    )

    assert paired.status_code == 201
    couple_payload = paired.json()
    assert "email" not in couple_payload["partner"]
    assert "gender" not in couple_payload["partner"]
    assert "password" not in paired.text.lower()
    assert "hash" not in paired.text.lower()

    alice_couple = client.get("/api/v1/couples/me", headers=headers(alice))
    bob_couple = client.get("/api/v1/couples/me", headers=headers(bob))

    assert alice_couple.status_code == 200
    assert bob_couple.status_code == 200
    assert alice_couple.json()["id"] == bob_couple.json()["id"] == couple_payload["id"]
    assert "email" not in alice_couple.json()["partner"]
    assert "email" not in bob_couple.json()["partner"]

    reused = client.post(
        "/api/v1/couples/bind",
        headers=headers(charlie),
        json={"code": invitation["code"]},
    )
    assert reused.status_code == 409
    assert error_code(reused) == "invitation_reused"

    with session_factory() as session:
        assert session.scalar(select(func.count()).select_from(Couple)) == 1
        assert session.scalar(select(func.count()).select_from(CoupleMember)) == 2


def test_pairing_exposes_each_partner_chosen_nickname(
    auth_runtime: tuple[TestClient, sessionmaker[Session]],
) -> None:
    client, _session_factory = auth_runtime
    alice = register(client, "alice@example.com", nickname="阿梨")
    bob = register(client, "bob@example.com", nickname="小柏")
    client.patch(
        "/api/v1/auth/me",
        headers=headers(bob),
        json={"avatar_key": "sky", "gender": "male"},
    )
    invitation = create_invitation(client, alice)

    client.post(
        "/api/v1/couples/bind",
        headers=headers(bob),
        json={"code": invitation["code"]},
    )
    alice_view = client.get("/api/v1/couples/me", headers=headers(alice))
    bob_view = client.get("/api/v1/couples/me", headers=headers(bob))

    assert alice_view.json()["partner"]["nickname"] == "小柏"
    assert alice_view.json()["partner"]["avatar_key"] == "sky"
    assert bob_view.json()["partner"]["nickname"] == "阿梨"


def test_user_cannot_redeem_their_own_invitation(
    auth_runtime: tuple[TestClient, sessionmaker[Session]],
) -> None:
    client, _session_factory = auth_runtime
    alice = register(client, "alice@example.com")
    bob = register(client, "bob@example.com")
    invitation = create_invitation(client, alice)

    self_redeem = client.post(
        "/api/v1/couples/bind",
        headers=headers(alice),
        json={"code": invitation["code"]},
    )

    assert self_redeem.status_code == 409
    assert error_code(self_redeem) == "self_invitation"

    still_valid = client.post(
        "/api/v1/couples/bind",
        headers=headers(bob),
        json={"code": invitation["code"]},
    )
    assert still_valid.status_code == 201


def test_expired_invitation_cannot_be_redeemed(
    auth_runtime: tuple[TestClient, sessionmaker[Session]],
) -> None:
    client, session_factory = auth_runtime
    alice = register(client, "alice@example.com")
    bob = register(client, "bob@example.com")
    invitation = create_invitation(client, alice)

    with session_factory() as session:
        stored = session.scalar(select(CoupleInvitation))
        assert stored is not None
        stored.expires_at = datetime.now(UTC) - timedelta(seconds=1)
        session.commit()

    expired = client.post(
        "/api/v1/couples/bind",
        headers=headers(bob),
        json={"code": invitation["code"]},
    )

    assert expired.status_code == 410
    assert error_code(expired) == "invitation_expired"


def test_already_paired_users_receive_distinct_safe_errors(
    auth_runtime: tuple[TestClient, sessionmaker[Session]],
) -> None:
    client, _session_factory = auth_runtime
    alice = register(client, "alice@example.com")
    bob = register(client, "bob@example.com")
    charlie = register(client, "charlie@example.com")
    alice_invitation = create_invitation(client, alice)
    bob_invitation = create_invitation(client, bob)

    client.post(
        "/api/v1/couples/bind",
        headers=headers(charlie),
        json={"code": bob_invitation["code"]},
    )
    redeemer_paired = client.post(
        "/api/v1/couples/bind",
        headers=headers(charlie),
        json={"code": alice_invitation["code"]},
    )
    assert redeemer_paired.status_code == 409
    assert error_code(redeemer_paired) == "user_already_paired"

    paired_creator = client.post("/api/v1/couples/invitations", headers=headers(bob))
    assert paired_creator.status_code == 409
    assert error_code(paired_creator) == "user_already_paired"


def test_inviter_pairing_after_creation_makes_invitation_unusable(
    auth_runtime: tuple[TestClient, sessionmaker[Session]],
) -> None:
    client, _session_factory = auth_runtime
    alice = register(client, "alice@example.com")
    bob = register(client, "bob@example.com")
    charlie = register(client, "charlie@example.com")
    alice_invitation = create_invitation(client, alice)
    charlie_invitation = create_invitation(client, charlie)

    response = client.post(
        "/api/v1/couples/bind",
        headers=headers(alice),
        json={"code": charlie_invitation["code"]},
    )
    assert response.status_code == 201

    unusable = client.post(
        "/api/v1/couples/bind",
        headers=headers(bob),
        json={"code": alice_invitation["code"]},
    )

    assert unusable.status_code == 409
    assert error_code(unusable) == "inviter_already_paired"


def test_current_couple_lookup_and_invalid_code_errors_are_safe(
    auth_runtime: tuple[TestClient, sessionmaker[Session]],
) -> None:
    client, _session_factory = auth_runtime
    alice = register(client, "alice@example.com")

    missing = client.get("/api/v1/couples/me", headers=headers(alice))
    not_found = client.post(
        "/api/v1/couples/bind",
        headers=headers(alice),
        json={"code": "000000"},
    )
    invalid_format = client.post(
        "/api/v1/couples/bind",
        headers=headers(alice),
        json={"code": "12345x"},
    )

    assert missing.status_code == 404
    assert error_code(missing) == "couple_not_found"
    assert not_found.status_code == 404
    assert error_code(not_found) == "invitation_not_found"
    assert invalid_format.status_code == 422
