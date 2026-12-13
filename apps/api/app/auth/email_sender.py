"""Configurable SMTP email sender for account codes.

No SMTP configured -> log fallback with masked recipient only. The code
itself is logged ONLY when TIMEMATE_EMAIL_DEV_LOG_CODE=true AND the
environment is not production (explicit dev switch). Real credentials come
from TIMEMATE_SMTP_* env vars; nothing is hard-coded.
"""

from __future__ import annotations

import logging
import smtplib
from email.message import EmailMessage

from app.settings import Settings

logger = logging.getLogger(__name__)

_SUBJECTS = {
    "verify_email": "TimeMate 邮箱验证码",
    "password_reset": "TimeMate 重置密码验证码",
}


def _mask(email: str) -> str:
    local, _, domain = email.partition("@")
    return f"{local[:1]}***@{domain}" if domain else "***"


class EmailSender:
    def __init__(self, settings: Settings) -> None:
        self.settings = settings

    @property
    def configured(self) -> bool:
        s = self.settings
        return bool(s.smtp_host and s.smtp_from)

    def send_code(self, *, email: str, purpose: str, code: str) -> None:
        minutes = (
            self.settings.email_verify_code_minutes
            if purpose == "verify_email"
            else self.settings.password_reset_token_minutes
        )
        if not self.configured:
            if self.settings.email_dev_log_code and not self.settings.is_production:
                logger.warning(
                    "EMAIL DEV CODE purpose=%s to=%s code=%s", purpose, _mask(email), code
                )
            else:
                logger.warning(
                    "Email not configured; code not sent purpose=%s to=%s",
                    purpose,
                    _mask(email),
                )
            return
        message = EmailMessage()
        message["Subject"] = _SUBJECTS.get(purpose, "TimeMate 验证码")
        message["From"] = self.settings.smtp_from
        message["To"] = email
        message.set_content(
            f"你的 TimeMate 验证码是 {code}，{minutes} 分钟内有效。"
            "如果不是你本人操作，请忽略这封邮件。"
        )
        try:
            with smtplib.SMTP(self.settings.smtp_host, self.settings.smtp_port, timeout=10) as smtp:
                if self.settings.smtp_use_tls:
                    smtp.starttls()
                if self.settings.smtp_username:
                    smtp.login(self.settings.smtp_username, self.settings.smtp_password or "")
                smtp.send_message(message)
        except Exception:
            # Never leak code / credentials; caller response stays uniform.
            logger.exception("Failed to send account email purpose=%s to=%s", purpose, _mask(email))
