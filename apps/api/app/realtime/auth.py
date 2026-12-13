from collections.abc import Callable, Iterable
from datetime import UTC, datetime

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.auth.security import TokenError, decode_token
from app.models import Couple, CoupleMember, User
from app.settings import Settings

WEB_AUTHENTICATION_PROTOCOL_PREFIX = "access-token."


def authenticate_websocket(
    session: Session,
    settings: Settings,
    authorization: str | None,
    protocols: Iterable[str] = (),
) -> User | None:
    scheme, _, token = (authorization or "").partition(" ")
    if scheme.casefold() != "bearer":
        token = ""
    if not token:
        token = next(
            (
                protocol.removeprefix(WEB_AUTHENTICATION_PROTOCOL_PREFIX)
                for protocol in protocols
                if protocol.startswith(WEB_AUTHENTICATION_PROTOCOL_PREFIX)
            ),
            "",
        )
    if not token:
        return None
    try:
        claims = decode_token(settings, token, "access")
    except TokenError:
        return None
    return session.get(User, claims["sub"])


def authenticate_websocket_with_claims(
    session: Session,
    settings: Settings,
    authorization: str | None,
    protocols: Iterable[str] = (),
) -> tuple[User | None, int | None]:
    scheme, _, token = (authorization or "").partition(" ")
    if scheme.casefold() != "bearer":
        token = ""
    if not token:
        token = next(
            (
                protocol.removeprefix(WEB_AUTHENTICATION_PROTOCOL_PREFIX)
                for protocol in protocols
                if protocol.startswith(WEB_AUTHENTICATION_PROTOCOL_PREFIX)
            ),
            "",
        )
    if not token:
        return None, None
    try:
        claims = decode_token(settings, token, "access")
    except TokenError:
        return None, None
    return session.get(User, claims["sub"]), claims.get("exp")


def websocket_still_authorized(
    session_factory: Callable[[], Session],
    *,
    user_id: str,
    couple_id: str,
    token_exp: int | None,
    now: datetime | None = None,
) -> bool:
    """Connection-lifetime recheck: token expiry, unlink, membership loss."""
    current = now or datetime.now(UTC)
    if token_exp is not None and int(current.timestamp()) >= token_exp:
        return False
    with session_factory() as session:
        if session.get(User, user_id) is None:
            return False
        membership = session.get(CoupleMember, user_id)
        if membership is None or membership.couple_id != couple_id:
            return False
        couple = session.get(Couple, couple_id)
        return couple is not None and couple.unlinked_at is None


def monitoring_consent_active(session_factory: Callable[[], Session], *, couple_id: str) -> bool:
    with session_factory() as session:
        members = session.scalars(
            select(CoupleMember).where(CoupleMember.couple_id == couple_id)
        ).all()
        return len(members) == 2 and all(
            member.monitoring_consent_at is not None for member in members
        )
