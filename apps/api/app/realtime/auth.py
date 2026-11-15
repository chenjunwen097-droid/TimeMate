from sqlalchemy.orm import Session

from app.auth.security import TokenError, decode_token
from app.models import User
from app.settings import Settings


def authenticate_websocket(
    session: Session,
    settings: Settings,
    authorization: str | None,
) -> User | None:
    scheme, _, token = (authorization or "").partition(" ")
    if scheme.casefold() != "bearer" or not token:
        return None
    try:
        claims = decode_token(settings, token, "access")
    except TokenError:
        return None
    return session.get(User, claims["sub"])
