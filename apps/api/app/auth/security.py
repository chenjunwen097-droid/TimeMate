from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from uuid import uuid4

import jwt
from pwdlib import PasswordHash

from app.settings import Settings

PASSWORD_HASH = PasswordHash.recommended()
DUMMY_PASSWORD_HASH = (
    "$argon2id$v=19$m=65536,t=3,p=4$GyxYGuYoHVZtVVKk5K3vmQ$"
    "6+MSesmA2s8h0ZuwLKD0KnhkoRYVWK6hgY7AWjxoxKU"
)


class TokenError(ValueError):
    pass


@dataclass(frozen=True)
class IssuedTokenPair:
    access_token: str
    refresh_token: str
    refresh_jti: str
    family_id: str
    refresh_expires_at: datetime


def hash_password(password: str) -> str:
    return PASSWORD_HASH.hash(password)


def verify_password(password: str, password_hash: str) -> bool:
    return PASSWORD_HASH.verify(password, password_hash)


def _encode_token(settings: Settings, claims: dict) -> str:
    return jwt.encode(claims, settings.jwt_secret, algorithm="HS256")


def issue_token_pair(
    settings: Settings,
    user_id: str,
    *,
    family_id: str | None = None,
    now: datetime | None = None,
    token_version: int = 0,
) -> IssuedTokenPair:
    issued_at = now or datetime.now(UTC)
    refresh_jti = str(uuid4())
    token_family = family_id or str(uuid4())
    access_expires_at = issued_at + timedelta(minutes=settings.access_token_minutes)
    refresh_expires_at = issued_at + timedelta(days=settings.refresh_token_days)
    shared_claims = {
        "sub": user_id,
        "iss": settings.jwt_issuer,
        "aud": settings.jwt_audience,
        "iat": issued_at,
        "family_id": token_family,
        "tv": token_version,
    }
    access_token = _encode_token(
        settings,
        {
            **shared_claims,
            "token_type": "access",
            "jti": str(uuid4()),
            "exp": access_expires_at,
        },
    )
    refresh_token = _encode_token(
        settings,
        {
            **shared_claims,
            "token_type": "refresh",
            "jti": refresh_jti,
            "exp": refresh_expires_at,
        },
    )
    return IssuedTokenPair(
        access_token=access_token,
        refresh_token=refresh_token,
        refresh_jti=refresh_jti,
        family_id=token_family,
        refresh_expires_at=refresh_expires_at,
    )


def issue_grace_token_pair(
    settings: Settings,
    user_id: str,
    *,
    family_id: str,
    refresh_jti: str,
    refresh_expires_at: datetime,
    now: datetime | None = None,
    token_version: int = 0,
) -> IssuedTokenPair:
    """Re-issue the successor pair for a within-grace refresh replay (I9).

    The refresh JWT is reconstructed with the successor's jti/exp; iat is
    derived as exp - refresh_token_days, which reproduces the originally
    issued token byte-for-byte, so a weak-network double submit converges
    on one refresh token instead of branching the family.
    """
    issued_at = now or datetime.now(UTC)
    if refresh_expires_at.tzinfo is None:
        refresh_expires_at = refresh_expires_at.replace(tzinfo=UTC)
    refresh_iat = refresh_expires_at - timedelta(days=settings.refresh_token_days)
    access_token = _encode_token(
        settings,
        {
            "sub": user_id,
            "iss": settings.jwt_issuer,
            "aud": settings.jwt_audience,
            "iat": issued_at,
            "family_id": family_id,
            "tv": token_version,
            "token_type": "access",
            "jti": str(uuid4()),
            "exp": issued_at + timedelta(minutes=settings.access_token_minutes),
        },
    )
    refresh_token = _encode_token(
        settings,
        {
            "sub": user_id,
            "iss": settings.jwt_issuer,
            "aud": settings.jwt_audience,
            "iat": refresh_iat,
            "family_id": family_id,
            "tv": token_version,
            "token_type": "refresh",
            "jti": refresh_jti,
            "exp": refresh_expires_at,
        },
    )
    return IssuedTokenPair(
        access_token=access_token,
        refresh_token=refresh_token,
        refresh_jti=refresh_jti,
        family_id=family_id,
        refresh_expires_at=refresh_expires_at,
    )


def decode_token(settings: Settings, token: str, expected_type: str) -> dict:
    try:
        claims = jwt.decode(
            token,
            settings.jwt_secret,
            algorithms=["HS256"],
            audience=settings.jwt_audience,
            issuer=settings.jwt_issuer,
        )
    except jwt.InvalidTokenError as exception:
        raise TokenError("Invalid token") from exception

    if claims.get("token_type") != expected_type:
        raise TokenError("Invalid token type")
    if not all(claims.get(name) for name in ("sub", "jti", "family_id")):
        raise TokenError("Missing token claims")
    return claims
