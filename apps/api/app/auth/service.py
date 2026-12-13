from datetime import UTC, datetime, timedelta

from fastapi import HTTPException, status
from sqlalchemy import select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.auth.security import (
    DUMMY_PASSWORD_HASH,
    IssuedTokenPair,
    TokenError,
    decode_token,
    hash_password,
    issue_grace_token_pair,
    issue_token_pair,
    verify_password,
)
from app.errors import APIError
from app.models import RefreshToken, User
from app.settings import Settings


class AuthService:
    def __init__(self, session: Session, settings: Settings) -> None:
        self.session = session
        self.settings = settings

    def register(
        self,
        email: str,
        password: str,
        nickname: str | None = None,
    ) -> tuple[User, IssuedTokenPair]:
        normalized_email = email.strip().casefold()
        existing = self.session.scalar(select(User).where(User.email == normalized_email))
        if existing is not None:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Unable to register with this email",
            )

        normalized_nickname = (
            nickname.strip() if nickname is not None else normalized_email.partition("@")[0]
        )
        user = User(
            email=normalized_email,
            nickname=normalized_nickname,
            password_hash=hash_password(password),
        )
        self.session.add(user)
        try:
            self.session.flush()
        except IntegrityError as exception:
            self.session.rollback()
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Unable to register with this email",
            ) from exception

        tokens = self._issue_session(user)
        self.session.commit()
        return user, tokens

    def login(self, email: str, password: str) -> tuple[User, IssuedTokenPair]:
        normalized_email = email.strip().casefold()
        user = self.session.scalar(select(User).where(User.email == normalized_email))
        password_is_valid = verify_password(
            password,
            user.password_hash if user is not None else DUMMY_PASSWORD_HASH,
        )
        if user is None or not password_is_valid:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Invalid email or password",
                headers={"WWW-Authenticate": "Bearer"},
            )

        tokens = self._issue_session(user)
        self.session.commit()
        return user, tokens

    def update_profile(self, user: User, changes: dict) -> User:
        if "nickname" in changes and changes["nickname"] is not None:
            user.nickname = changes["nickname"]
        if "avatar_key" in changes and changes["avatar_key"] is not None:
            user.avatar_key = changes["avatar_key"]
        if "avatar_object_key" in changes:
            object_key = (changes["avatar_object_key"] or "").strip()
            if not object_key:
                user.avatar_object_key = None
            else:
                expected_prefix = f"avatars/{user.id}/"
                if not object_key.startswith(expected_prefix) or ".." in object_key:
                    raise APIError(
                        422,
                        "invalid_avatar_object_key",
                        "Avatar object key is invalid for current user",
                    )
                user.avatar_object_key = object_key
        if "gender" in changes:
            user.gender = changes["gender"]
        self.session.commit()
        return user

    def refresh(self, refresh_token: str) -> tuple[User, IssuedTokenPair]:
        claims = self._decode(refresh_token, expected_type="refresh")
        token_record = self.session.scalar(
            select(RefreshToken).where(RefreshToken.jti == claims["jti"]).with_for_update()
        )
        user = self.session.get(User, claims["sub"])
        if (
            token_record is None
            or user is None
            or token_record.user_id != user.id
            or token_record.family_id != claims["family_id"]
        ):
            raise self._invalid_refresh()

        now = datetime.now(UTC)
        if token_record.revoked_at is not None:
            grace_pair = self._grace_pair(token_record, user, now)
            if grace_pair is not None:
                return user, grace_pair
            if token_record.replaced_by_jti is not None:
                self.session.execute(
                    update(RefreshToken)
                    .where(
                        RefreshToken.family_id == token_record.family_id,
                        RefreshToken.revoked_at.is_(None),
                    )
                    .values(revoked_at=now)
                )
                self.session.commit()
                raise HTTPException(
                    status_code=status.HTTP_401_UNAUTHORIZED,
                    detail="Refresh token reuse detected",
                    headers={"WWW-Authenticate": "Bearer"},
                )
            raise self._invalid_refresh()

        if self._as_utc(token_record.expires_at) <= now:
            token_record.revoked_at = now
            self.session.commit()
            raise self._invalid_refresh()

        tokens = self._issue_session(user, family_id=token_record.family_id)
        token_record.revoked_at = now
        token_record.replaced_by_jti = tokens.refresh_jti
        self.session.commit()
        return user, tokens

    def logout(self, user: User, refresh_token: str) -> None:
        claims = self._decode(refresh_token, expected_type="refresh")
        token_record = self.session.scalar(
            select(RefreshToken).where(RefreshToken.jti == claims["jti"]).with_for_update()
        )
        if (
            token_record is None
            or token_record.user_id != user.id
            or claims["sub"] != user.id
            or token_record.family_id != claims["family_id"]
        ):
            raise self._invalid_refresh()

        if token_record.revoked_at is None:
            token_record.revoked_at = datetime.now(UTC)
            self.session.commit()


    def _grace_pair(
        self, token_record: RefreshToken, user: User, now: datetime
    ) -> IssuedTokenPair | None:
        """Within-grace replay of a just-rotated token returns its successor."""
        if token_record.replaced_by_jti is None or token_record.revoked_at is None:
            return None
        revoked_at = self._as_utc(token_record.revoked_at)
        grace = timedelta(seconds=max(0, self.settings.refresh_grace_seconds))
        if now - revoked_at > grace:
            return None
        successor = self.session.get(RefreshToken, token_record.replaced_by_jti)
        if (
            successor is None
            or successor.user_id != user.id
            or successor.family_id != token_record.family_id
            or successor.revoked_at is not None
            or self._as_utc(successor.expires_at) <= now
        ):
            return None
        return issue_grace_token_pair(
            self.settings,
            user.id,
            family_id=successor.family_id,
            refresh_jti=successor.jti,
            refresh_expires_at=self._as_utc(successor.expires_at),
            now=now,
        )

    def _issue_session(
        self,
        user: User,
        *,
        family_id: str | None = None,
    ) -> IssuedTokenPair:
        tokens = issue_token_pair(self.settings, user.id, family_id=family_id)
        self.session.add(
            RefreshToken(
                jti=tokens.refresh_jti,
                family_id=tokens.family_id,
                user_id=user.id,
                expires_at=tokens.refresh_expires_at,
            )
        )
        return tokens

    def _decode(self, token: str, *, expected_type: str) -> dict:
        try:
            return decode_token(self.settings, token, expected_type)
        except TokenError as exception:
            raise self._invalid_refresh() from exception

    @staticmethod
    def _invalid_refresh() -> HTTPException:
        return HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid refresh token",
            headers={"WWW-Authenticate": "Bearer"},
        )

    @staticmethod
    def _as_utc(value: datetime) -> datetime:
        if value.tzinfo is None:
            return value.replace(tzinfo=UTC)
        return value.astimezone(UTC)
