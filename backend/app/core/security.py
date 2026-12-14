import secrets
from datetime import datetime, timedelta, timezone

from argon2 import PasswordHasher
from argon2.exceptions import VerifyMismatchError

from app.core.config import get_settings

ph = PasswordHasher(time_cost=3, memory_cost=65536, parallelism=2)


def hash_pin(pin: str) -> str:
    return ph.hash(pin)


def verify_pin(pin_hash: str, pin: str) -> bool:
    try:
        return ph.verify(pin_hash, pin)
    except VerifyMismatchError:
        return False


def generate_session_token() -> str:
    return secrets.token_urlsafe(32)


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


def session_expiry() -> datetime:
    settings = get_settings()
    return utcnow() + timedelta(hours=settings.session_hours)


def lockout_until() -> datetime:
    settings = get_settings()
    return utcnow() + timedelta(minutes=settings.lockout_minutes)
