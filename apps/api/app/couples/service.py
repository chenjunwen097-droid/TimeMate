import hashlib
import hmac
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from uuid import uuid4

from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.errors import APIError
from app.models import Couple, CoupleInvitation, CoupleMember, User
from app.settings import Settings

INVITATION_LIFETIME = timedelta(hours=24)


@dataclass(frozen=True)
class CreatedInvitation:
    invitation: CoupleInvitation
    code: str


@dataclass(frozen=True)
class CurrentCouple:
    couple: Couple
    partner: User


class CoupleService:
    def __init__(self, session: Session, settings: Settings) -> None:
        self.session = session
        self.settings = settings

    def create_invitation(self, user: User) -> CreatedInvitation:
        self._lock_users([user.id])
        now = datetime.now(UTC)
        self._require_unpaired(user.id, "user_already_paired")
        active = self.session.scalar(
            select(CoupleInvitation).where(
                CoupleInvitation.inviter_user_id == user.id,
                CoupleInvitation.used_at.is_(None),
                CoupleInvitation.expires_at > now,
            )
        )
        if active is not None:
            raise APIError(
                409,
                "invitation_already_active",
                "An active invitation already exists",
            )

        invitation_id, code, code_hash = self._new_code(now)
        invitation = CoupleInvitation(
            id=invitation_id,
            inviter_user_id=user.id,
            code_hash=code_hash,
            created_at=now,
            expires_at=now + INVITATION_LIFETIME,
        )
        self.session.add(invitation)
        self.session.commit()
        return CreatedInvitation(invitation=invitation, code=code)

    def get_active_invitation(self, user: User) -> CreatedInvitation:
        self._require_unpaired(user.id, "user_already_paired")
        invitation = self.session.scalar(
            select(CoupleInvitation).where(
                CoupleInvitation.inviter_user_id == user.id,
                CoupleInvitation.used_at.is_(None),
                CoupleInvitation.expires_at > datetime.now(UTC),
            )
        )
        if invitation is None:
            raise APIError(404, "invitation_not_active", "No active invitation was found")
        return CreatedInvitation(
            invitation=invitation,
            code=self._derive_code(invitation.id),
        )

    def redeem(self, user: User, code: str) -> CurrentCouple:
        code_hash = self._hash_code(code)
        now = datetime.now(UTC)
        candidates = self.session.scalars(
            select(CoupleInvitation)
            .where(CoupleInvitation.code_hash == code_hash)
            .order_by(CoupleInvitation.created_at.desc())
        ).all()
        if not candidates:
            raise APIError(404, "invitation_not_found", "Invitation not found")

        invitation = next(
            (
                candidate
                for candidate in candidates
                if candidate.used_at is None and self._as_utc(candidate.expires_at) > now
            ),
            candidates[0],
        )
        invitation = self.session.scalar(
            select(CoupleInvitation).where(CoupleInvitation.id == invitation.id).with_for_update()
        )
        if invitation is None:
            raise APIError(404, "invitation_not_found", "Invitation not found")
        if invitation.used_at is not None:
            raise APIError(409, "invitation_reused", "Invitation has already been used")
        if self._as_utc(invitation.expires_at) <= now:
            raise APIError(410, "invitation_expired", "Invitation has expired")
        if invitation.inviter_user_id == user.id:
            raise APIError(409, "self_invitation", "You cannot redeem your own invitation")

        self._lock_users([user.id, invitation.inviter_user_id])
        self._require_unpaired(user.id, "user_already_paired")
        self._require_unpaired(invitation.inviter_user_id, "inviter_already_paired")

        couple = Couple()
        self.session.add(couple)
        self.session.flush()
        self.session.add_all(
            [
                CoupleMember(user_id=user.id, couple_id=couple.id),
                CoupleMember(user_id=invitation.inviter_user_id, couple_id=couple.id),
            ]
        )
        invitation.used_at = now
        invitation.used_by_user_id = user.id
        try:
            self.session.commit()
        except IntegrityError as exception:
            self.session.rollback()
            raise APIError(409, "user_already_paired", "A user is already paired") from exception

        partner = self.session.get(User, invitation.inviter_user_id)
        if partner is None:
            self.session.rollback()
            raise APIError(409, "inviter_already_paired", "Invitation creator is unavailable")
        return CurrentCouple(couple=couple, partner=partner)

    def get_current(self, user_id: str) -> CurrentCouple:
        membership = self.session.get(CoupleMember, user_id)
        if membership is None:
            raise APIError(404, "couple_not_found", "No active Couple was found")

        couple = self.session.get(Couple, membership.couple_id)
        partner_membership = self.session.scalar(
            select(CoupleMember).where(
                CoupleMember.couple_id == membership.couple_id,
                CoupleMember.user_id != user_id,
            )
        )
        if couple is None or partner_membership is None:
            raise APIError(404, "couple_not_found", "No active Couple was found")
        partner = self.session.get(User, partner_membership.user_id)
        if partner is None:
            raise APIError(404, "couple_not_found", "No active Couple was found")
        return CurrentCouple(couple=couple, partner=partner)

    def _new_code(self, now: datetime) -> tuple[str, str, str]:
        for _attempt in range(20):
            invitation_id = str(uuid4())
            code = self._derive_code(invitation_id)
            code_hash = self._hash_code(code)
            active_collision = self.session.scalar(
                select(CoupleInvitation.id).where(
                    CoupleInvitation.code_hash == code_hash,
                    CoupleInvitation.used_at.is_(None),
                    CoupleInvitation.expires_at > now,
                )
            )
            if active_collision is None:
                return invitation_id, code, code_hash
        raise APIError(503, "invitation_unavailable", "Unable to create an invitation")

    def _derive_code(self, invitation_id: str) -> str:
        digest = hmac.new(
            self.settings.invitation_secret.encode(),
            f"couple-invitation-code:{invitation_id}".encode(),
            hashlib.sha256,
        ).digest()
        value = int.from_bytes(digest[:8], "big") % 900_000 + 100_000
        return f"{value:06d}"

    def _hash_code(self, code: str) -> str:
        return hmac.new(
            self.settings.invitation_secret.encode(),
            f"couple-invitation:{code}".encode(),
            hashlib.sha256,
        ).hexdigest()

    def _lock_users(self, user_ids: list[str]) -> None:
        self.session.scalars(
            select(User).where(User.id.in_(sorted(user_ids))).order_by(User.id).with_for_update()
        ).all()

    def _require_unpaired(self, user_id: str, code: str) -> None:
        membership = self.session.scalar(
            select(CoupleMember).where(CoupleMember.user_id == user_id).with_for_update()
        )
        if membership is not None:
            raise APIError(409, code, "A user is already paired")

    @staticmethod
    def _as_utc(value: datetime) -> datetime:
        if value.tzinfo is None:
            return value.replace(tzinfo=UTC)
        return value.astimezone(UTC)
