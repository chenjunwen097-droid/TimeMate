import os
import secrets
from urllib.parse import urlsplit


def parse_cors_origins(value: str) -> list[str]:
    origins = []
    for entry in value.split(","):
        entry = entry.strip()
        if not entry:
            continue
        try:
            parsed = urlsplit(entry)
            port = parsed.port
        except ValueError:
            raise ValueError("TIMEMATE_CORS_ORIGINS contains a malformed origin") from None
        if (
            parsed.scheme not in ("http", "https")
            or not parsed.hostname
            or parsed.username is not None
            or parsed.password is not None
            or parsed.path not in ("", "/")
            or parsed.query
            or parsed.fragment
        ):
            raise ValueError("TIMEMATE_CORS_ORIGINS must contain only origin URLs")
        if parsed.scheme == "http" and parsed.hostname.lower() not in (
            "localhost",
            "127.0.0.1",
            "::1",
        ):
            raise ValueError("HTTP CORS origins are allowed only for loopback hosts")
        try:
            host = parsed.hostname.encode("idna").decode("ascii").lower()
        except UnicodeError:
            raise ValueError("TIMEMATE_CORS_ORIGINS contains an invalid hostname") from None
        if ":" in host:
            host = f"[{host}]"
        default_port = (parsed.scheme == "http" and port == 80) or (
            parsed.scheme == "https" and port == 443
        )
        origin = f"{parsed.scheme}://{host}"
        if port is not None and not default_port:
            origin += f":{port}"
        if origin not in origins:
            origins.append(origin)
    return origins


def validate(env):
    if env.get("ENVIRONMENT") != "production":
        return
    try:
        parse_cors_origins(env.get("TIMEMATE_CORS_ORIGINS", ""))
    except ValueError as exc:
        raise RuntimeError(str(exc)) from None
    key = env.get("JWT_SECRET", "")
    if len(key) < 32 or len(set(key)) < 12 or key in (key + key)[1:-1]:
        raise RuntimeError("JWT_SECRET must be a random secret of at least 32 characters")
    if env.get("DEV_CODES", "0") != "0":
        raise RuntimeError("DEV_CODES must be 0 in production")
    # Unauthenticated debug surfaces must never ride along into production:
    # DOLL_GUEST_DEBUG exposes device control/alerts without login, and
    # TIMEMATE_CORS_DEV opens wildcard CORS. Refuse to start if either is on.
    for field in ("DOLL_GUEST_DEBUG", "TIMEMATE_CORS_DEV"):
        if env.get(field, "").strip().lower() in ("1", "true", "yes", "on"):
            raise RuntimeError(f"{field} must be off in production")
    for field in ("SMTP_HOST", "SMTP_USER", "SMTP_PASSWORD", "DATABASE_URL"):
        if not env.get(field, "").strip():
            raise RuntimeError(f"{field} required in production")
    from urllib.parse import urlparse
    public = urlparse(env.get("S3_PUBLIC_ENDPOINT", ""))
    if public.scheme != "https" or public.hostname in (None,"localhost","127.0.0.1","::1","media.example.com"):
        raise RuntimeError("Set S3_PUBLIC_ENDPOINT to a reachable HTTPS media domain")


validate(os.environ)
production = os.getenv("ENVIRONMENT") == "production"
secret = (os.getenv("JWT_SECRET") or secrets.token_hex(32)).encode()
