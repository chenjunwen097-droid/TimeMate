import hashlib
import secrets
from datetime import UTC, datetime, timedelta

from fastapi import HTTPException, status
from sqlalchemy import delete, select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.auth.email_sender import EmailSender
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
from app.models import (
    AccountToken,
    AssistantEpisode,
    AssistantMessage,
    ConflictAnalysis,
    Couple,
    CoupleInvitation,
    CoupleMember,
    Diary,
    DollBinding,
    DollLightState,
    DollMissEvent,
    PrivateVentAudioAttempt,
    PrivateVentSession,
    RefreshToken,
    User,
    UserPrivateMemory,
)
from app.settings import Settings


class AuthService:
    def __init__(self, session: Session, settings: Settings, email_sender=None) -> None:
        self.session = session
        self.settings = settings
        self.email_sender = email_sender or EmailSender(settings)

    def register(
        self,
        email: str,
        password: str,
        nickname: str | None = None,
    ) -> tuple[User, IssuedTokenPair]:
        normalized_email = email.strip().casefold()
        existing = self.session.scalar(select(User).where(User.email == normalized_email))
        if existing is None and self._email_in_cooldown(normalized_email):
            existing = True  # type: ignore[assignment]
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
        code = self._create_code(user, "verify_email", self.settings.email_verify_code_minutes)
        self.session.commit()
        self.email_sender.send_code(email=user.email, purpose="verify_email", code=code)
        return user, tokens

    def login(self, email: str, password: str) -> tuple[User, IssuedTokenPair]:
        normalized_email = email.strip().casefold()
        user = self.session.scalar(select(User).where(User.email == normalized_email))
        password_is_valid = verify_password(
            password,
            user.password_hash if user is not None else DUMMY_PASSWORD_HASH,
        )
        if user is None or user.deleted_at is not None or not password_is_valid:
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
            or user.deleted_at is not None
            or int(claims.get("tv") or 0) != (user.token_version or 0)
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

    # -- account system ---------------------------------------------------
    @staticmethod
    def _email_hash(email: str) -> str:
        return hashlib.sha256(email.strip().casefold().encode()).hexdigest()

    def _email_in_cooldown(self, email: str) -> bool:
        cutoff = datetime.now(UTC) - timedelta(days=30)
        rows = self.session.scalars(
            select(User).where(User.deleted_email_hash == self._email_hash(email))
        ).all()
        return any(r.deleted_at is not None and self._as_utc(r.deleted_at) > cutoff for r in rows)

    def _active_user(self, email: str) -> User | None:
        user = self.session.scalar(select(User).where(User.email == email.strip().casefold()))
        return user if user is not None and user.deleted_at is None else None

    def _create_code(self, user: User, purpose: str, minutes: int) -> str:
        now = datetime.now(UTC)
        self.session.execute(
            update(AccountToken)
            .where(
                AccountToken.user_id == user.id,
                AccountToken.purpose == purpose,
                AccountToken.used_at.is_(None),
            )
            .values(used_at=now)
        )
        code = f"{secrets.randbelow(1_000_000):06d}"
        self.session.add(
            AccountToken(
                user_id=user.id,
                purpose=purpose,
                code_hash=hashlib.sha256(f"{purpose}:{user.id}:{code}".encode()).hexdigest(),
                expires_at=now + timedelta(minutes=minutes),
            )
        )
        return code

    def _request_code(self, email: str, purpose: str, minutes: int) -> None:
        """Anti-enumeration: silently no-op for unknown/deleted accounts."""
        user = self._active_user(email)
        if user is None:
            return
        if purpose == "verify_email" and user.email_verified_at is not None:
            return
        code = self._create_code(user, purpose, minutes)
        self.session.commit()
        self.email_sender.send_code(email=user.email, purpose=purpose, code=code)

    def request_email_verification(self, email: str) -> None:
        self._request_code(email, "verify_email", self.settings.email_verify_code_minutes)

    def request_password_reset(self, email: str) -> None:
        self._request_code(email, "password_reset", self.settings.password_reset_token_minutes)

    def _consume_code(self, email: str, purpose: str, code: str) -> User:
        user = self._active_user(email)
        token = None
        if user is not None:
            token = self.session.scalar(
                select(AccountToken)
                .where(
                    AccountToken.user_id == user.id,
                    AccountToken.purpose == purpose,
                    AccountToken.used_at.is_(None),
                )
                .order_by(AccountToken.created_at.desc())
            )
        now = datetime.now(UTC)
        valid = (
            user is not None
            and token is not None
            and self._as_utc(token.expires_at) > now
            and token.attempts < self.settings.account_code_max_attempts
            and secrets.compare_digest(
                token.code_hash,
                hashlib.sha256(f"{purpose}:{user.id}:{code}".encode()).hexdigest(),
            )
        )
        if not valid:
            if token is not None and self._as_utc(token.expires_at) > now:
                token.attempts += 1
                if token.attempts >= self.settings.account_code_max_attempts:
                    token.used_at = now
                self.session.commit()
            raise APIError(400, "invalid_code", "Code is invalid or expired")
        token.used_at = now
        return user

    def confirm_email_verification(self, email: str, code: str) -> None:
        user = self._consume_code(email, "verify_email", code)
        user.email_verified_at = datetime.now(UTC)
        self.session.commit()

    def _revoke_all_sessions(self, user: User) -> None:
        user.token_version = (user.token_version or 0) + 1
        self.session.execute(
            update(RefreshToken)
            .where(RefreshToken.user_id == user.id, RefreshToken.revoked_at.is_(None))
            .values(revoked_at=datetime.now(UTC))
        )

    def reset_password(self, email: str, token: str, new_password: str) -> None:
        user = self._consume_code(email, "password_reset", token)
        user.password_hash = hash_password(new_password)
        self._revoke_all_sessions(user)
        self.session.commit()

    def change_password(
        self, user: User, current_password: str, new_password: str
    ) -> IssuedTokenPair:
        if not verify_password(current_password, user.password_hash):
            raise APIError(401, "invalid_password", "Current password is incorrect")
        user.password_hash = hash_password(new_password)
        self._revoke_all_sessions(user)
        tokens = self._issue_session(user)
        self.session.commit()
        return tokens

    def delete_account(self, user: User, password: str) -> None:
        """Soft-delete + immediate private-data purge.

        Shared couple data follows the existing unlink rule: couple is
        unlinked with 30-day retention, then couples/purge.py deletes it.
        Partner therefore sees unpaired state immediately. Email is
        released only after a 30-day cooldown (deleted_email_hash).
        """
        if not verify_password(password, user.password_hash):
            raise APIError(401, "invalid_password", "Password is incorrect")
        now = datetime.now(UTC)
        membership = self.session.get(CoupleMember, user.id)
        if membership is not None:
            couple = self.session.get(Couple, membership.couple_id)
            if couple is not None and couple.unlinked_at is None:
                couple.unlinked_at = now
                couple.retention_expires_at = now + timedelta(days=30)
            self.session.execute(
                delete(CoupleMember).where(CoupleMember.couple_id == membership.couple_id)
            )
        for model, column in (
            (Diary, Diary.user_id),
            (PrivateVentSession, PrivateVentSession.user_id),
            (PrivateVentAudioAttempt, PrivateVentAudioAttempt.user_id),
            (AssistantMessage, AssistantMessage.user_id),
            (AssistantEpisode, AssistantEpisode.user_id),
            (UserPrivateMemory, UserPrivateMemory.user_id),
            (ConflictAnalysis, ConflictAnalysis.requester_user_id),
            (CoupleInvitation, CoupleInvitation.inviter_user_id),
            (DollLightState, DollLightState.user_id),
            (DollBinding, DollBinding.user_id),
            (DollMissEvent, DollMissEvent.sender_user_id),
            (AccountToken, AccountToken.user_id),
            (RefreshToken, RefreshToken.user_id),
        ):
            self.session.execute(delete(model).where(column == user.id))
        user.deleted_email_hash = self._email_hash(user.email)
        user.email = f"deleted-{user.id}@deleted.invalid"
        user.nickname = "已注销用户"
        user.avatar_object_key = None
        user.gender = None
        user.password_hash = hash_password(secrets.token_urlsafe(32))
        user.deleted_at = now
        user.token_version = (user.token_version or 0) + 1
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
            token_version=user.token_version or 0,
        )

    def _issue_session(
        self,
        user: User,
        *,
        family_id: str | None = None,
    ) -> IssuedTokenPair:
        tokens = issue_token_pair(
            self.settings, user.id, family_id=family_id, token_version=user.token_version or 0
        )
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
