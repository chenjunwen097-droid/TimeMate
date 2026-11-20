from collections.abc import Iterable

from sqlalchemy.orm import Session

from app.auth.security import TokenError, decode_token
from app.models import User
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
