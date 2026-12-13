"""Account system: email verification, password reset/change, deletion."""

from datetime import UTC, datetime, timedelta

from sqlalchemy import select, update


class CapturingSender:
    def __init__(self):
        self.sent = []  # (email, purpose, code)

    def send_code(self, *, email, purpose, code):
        self.sent.append((email, purpose, code))

    def last_code(self, purpose):
        return [c for _, p, c in self.sent if p == purpose][-1]


def _setup(auth_runtime):
    client, factory = auth_runtime
    sender = CapturingSender()
    client.app.state.email_sender = sender
    return client, factory, sender


def _register(client, email="a@example.com", password="password123"):
    r = client.post(
        "/api/v1/auth/register",
        json={"nickname": "A", "email": email, "password": password},
    )
    assert r.status_code == 201, r.text
    return r.json()


def _auth(token):
    return {"Authorization": f"Bearer {token}"}


def test_register_unverified_then_verify_code(auth_runtime):
    client, factory, sender = _setup(auth_runtime)
    body = _register(client)
    assert body["user"]["email_verified"] is False
    code = sender.last_code("verify_email")
    assert len(code) == 6 and code.isdigit()
    bad = client.post(
        "/api/v1/auth/email-verification/confirm",
        json={"email": "a@example.com", "code": "000000" if code != "000000" else "111111"},
    )
    assert bad.status_code == 400
    ok = client.post(
        "/api/v1/auth/email-verification/confirm",
        json={"email": "a@example.com", "code": code},
    )
    assert ok.status_code == 200, ok.text
    me = client.get("/api/v1/auth/me", headers=_auth(body["access_token"]))
    assert me.json()["email_verified"] is True
    reuse = client.post(
        "/api/v1/auth/email-verification/confirm",
        json={"email": "a@example.com", "code": code},
    )
    assert reuse.status_code == 400


def test_expired_verify_code_rejected(auth_runtime):
    client, factory, sender = _setup(auth_runtime)
    _register(client)
    code = sender.last_code("verify_email")
    from app.models import AccountToken

    with factory() as s:
        s.execute(update(AccountToken).values(expires_at=datetime.now(UTC) - timedelta(minutes=1)))
        s.commit()
    r = client.post(
        "/api/v1/auth/email-verification/confirm",
        json={"email": "a@example.com", "code": code},
    )
    assert r.status_code == 400


def test_forgot_and_resend_anti_enumeration(auth_runtime):
    client, factory, sender = _setup(auth_runtime)
    _register(client)
    for path in ("/api/v1/auth/password/forgot", "/api/v1/auth/email-verification/request"):
        known = client.post(path, json={"email": "a@example.com"})
        unknown = client.post(path, json={"email": "nobody@example.com"})
        assert known.status_code == unknown.status_code == 200
        assert known.json() == unknown.json()


def test_password_reset_invalidates_old_tokens(auth_runtime):
    client, factory, sender = _setup(auth_runtime)
    body = _register(client)
    client.post("/api/v1/auth/password/forgot", json={"email": "a@example.com"})
    code = sender.last_code("password_reset")
    wrong = client.post(
        "/api/v1/auth/password/reset",
        json={
            "email": "a@example.com",
            "token": "000000" if code != "000000" else "111111",
            "new_password": "newpassword123",
        },
    )
    assert wrong.status_code == 400
    ok = client.post(
        "/api/v1/auth/password/reset",
        json={"email": "a@example.com", "token": code, "new_password": "newpassword123"},
    )
    assert ok.status_code == 200, ok.text
    assert client.get("/api/v1/auth/me", headers=_auth(body["access_token"])).status_code == 401
    assert (
        client.post(
            "/api/v1/auth/refresh", json={"refresh_token": body["refresh_token"]}
        ).status_code
        == 401
    )
    assert (
        client.post(
            "/api/v1/auth/login", json={"email": "a@example.com", "password": "password123"}
        ).status_code
        == 401
    )
    assert (
        client.post(
            "/api/v1/auth/login",
            json={"email": "a@example.com", "password": "newpassword123"},
        ).status_code
        == 200
    )
    reuse = client.post(
        "/api/v1/auth/password/reset",
        json={"email": "a@example.com", "token": code, "new_password": "another12345"},
    )
    assert reuse.status_code == 400


def test_expired_reset_token_rejected(auth_runtime):
    client, factory, sender = _setup(auth_runtime)
    _register(client)
    client.post("/api/v1/auth/password/forgot", json={"email": "a@example.com"})
    code = sender.last_code("password_reset")
    from app.models import AccountToken

    with factory() as s:
        s.execute(
            update(AccountToken)
            .where(AccountToken.purpose == "password_reset")
            .values(expires_at=datetime.now(UTC) - timedelta(minutes=1))
        )
        s.commit()
    r = client.post(
        "/api/v1/auth/password/reset",
        json={"email": "a@example.com", "token": code, "new_password": "newpassword123"},
    )
    assert r.status_code == 400


def test_forgot_rate_limited(auth_runtime):
    client, factory, sender = _setup(auth_runtime)
    _register(client)
    statuses = [
        client.post("/api/v1/auth/password/forgot", json={"email": "a@example.com"}).status_code
        for _ in range(8)
    ]
    assert 429 in statuses


def test_change_password_requires_old_and_invalidates(auth_runtime):
    client, factory, sender = _setup(auth_runtime)
    body = _register(client)
    bad = client.post(
        "/api/v1/auth/me/password",
        headers=_auth(body["access_token"]),
        json={"current_password": "wrong-password", "new_password": "newpassword123"},
    )
    assert bad.status_code in (400, 401)
    ok = client.post(
        "/api/v1/auth/me/password",
        headers=_auth(body["access_token"]),
        json={"current_password": "password123", "new_password": "newpassword123"},
    )
    assert ok.status_code == 200, ok.text
    new_body = ok.json()
    assert client.get("/api/v1/auth/me", headers=_auth(body["access_token"])).status_code == 401
    assert client.get("/api/v1/auth/me", headers=_auth(new_body["access_token"])).status_code == 200
    assert (
        client.post(
            "/api/v1/auth/refresh", json={"refresh_token": body["refresh_token"]}
        ).status_code
        == 401
    )


def test_delete_account_cleans_private_and_unlinks(auth_runtime):
    client, factory, sender = _setup(auth_runtime)
    a = _register(client, "a@example.com")
    b = _register(client, "b@example.com")
    # pair them
    inv = client.post("/api/v1/couples/invitations", headers=_auth(a["access_token"]))
    assert inv.status_code in (200, 201), inv.text
    code = inv.json().get("code") or inv.json().get("invitation_code")
    joined = client.post(
        "/api/v1/couples/bind", headers=_auth(b["access_token"]), json={"code": code}
    )
    assert joined.status_code in (200, 201), joined.text

    from app.models import Couple, CoupleMember, Diary, PrivateVentSession, User

    with factory() as s:
        s.add(Diary(user_id=a["user"]["id"], entry_date="2026-12-13", content="x"))
        s.add(
            PrivateVentSession(
                user_id=a["user"]["id"],
                source_text="secret",
                surface_emotion="x",
                triggering_event="x",
                possible_need="x",
                desired_response="x",
                draft_emotion_only="x",
                draft_need_minimal="x",
                draft_original="x",
                expires_at=datetime.now(UTC) + timedelta(days=7),
            )
        )
        s.commit()

    bad = client.request(
        "DELETE",
        "/api/v1/auth/me",
        headers=_auth(a["access_token"]),
        json={"password": "wrong-password"},
    )
    assert bad.status_code in (400, 401)
    ok = client.request(
        "DELETE",
        "/api/v1/auth/me",
        headers=_auth(a["access_token"]),
        json={"password": "password123"},
    )
    assert ok.status_code == 204, ok.text
    assert client.get("/api/v1/auth/me", headers=_auth(a["access_token"])).status_code == 401
    assert (
        client.post(
            "/api/v1/auth/login", json={"email": "a@example.com", "password": "password123"}
        ).status_code
        == 401
    )
    with factory() as s:
        assert s.scalars(select(Diary).where(Diary.user_id == a["user"]["id"])).all() == []
        assert (
            s.scalars(
                select(PrivateVentSession).where(PrivateVentSession.user_id == a["user"]["id"])
            ).all()
            == []
        )
        assert s.scalars(select(CoupleMember)).all() == []
        couple = s.scalars(select(Couple)).one()
        assert couple.unlinked_at is not None and couple.retention_expires_at is not None
        deleted = s.get(User, a["user"]["id"])
        assert deleted.deleted_at is not None
        assert deleted.email != "a@example.com"
        assert deleted.nickname != "A"
    # partner sees unpaired state
    partner_couple = client.get("/api/v1/couples/me", headers=_auth(b["access_token"]))
    assert partner_couple.status_code == 404
    # email cooldown: cannot re-register immediately, can after 31 days
    again = client.post(
        "/api/v1/auth/register",
        json={"nickname": "A2", "email": "a@example.com", "password": "password123"},
    )
    assert again.status_code == 409
    with factory() as s:
        s.execute(
            update(User)
            .where(User.id == a["user"]["id"])
            .values(deleted_at=datetime.now(UTC) - timedelta(days=31))
        )
        s.commit()
    again2 = client.post(
        "/api/v1/auth/register",
        json={"nickname": "A2", "email": "a@example.com", "password": "password123"},
    )
    assert again2.status_code == 201, again2.text
