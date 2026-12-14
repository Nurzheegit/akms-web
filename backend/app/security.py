"""Password hashing, session tokens, CSRF guard and role-based permissions."""
import base64
import hashlib
import hmac
import secrets
import time
from datetime import timedelta
from typing import Optional

import jwt
from fastapi import Cookie, Depends, Header, HTTPException, Request
from sqlalchemy.orm import Session

from . import config
from .db import SessionLocal, get_db
from .models import User, utcnow

COOKIE = "akms_session"

PERMISSIONS = {
    "keys:read": {"admin", "security_officer", "operator", "auditor"},
    "keys:create": {"admin", "operator"},
    "keys:rotate": {"security_officer", "operator"},
    "keys:revoke": {"security_officer"},
    "keys:destroy": {"security_officer"},
    "keys:use": {"operator"},  # separation of duties: whoever manages users cannot use keys
    "alerts:handle": {"security_officer", "operator"},
    "policy:write": {"security_officer"},
    "audit:read": {"security_officer", "auditor"},
    "users:manage": {"admin"},
    "demo:attack": {"security_officer", "operator"},
}


def _pbkdf2(password: str, salt: bytes) -> bytes:
    return hashlib.pbkdf2_hmac("sha256", password.encode(), salt, config.PBKDF2_ITERATIONS)


def hash_password(password: str) -> str:
    salt = secrets.token_bytes(16)
    return f"pbkdf2_sha256${base64.b64encode(salt).decode()}${base64.b64encode(_pbkdf2(password, salt)).decode()}"


def verify_password(password: str, stored: str) -> bool:
    _, salt, digest = stored.split("$")
    return hmac.compare_digest(_pbkdf2(password, base64.b64decode(salt)), base64.b64decode(digest))


class LoginLimiter:
    """At most `limit` failed logins per username and address within `window` seconds."""

    def __init__(self, limit: int = 5, window: int = 60):
        self.limit, self.window, self.failures = limit, window, {}

    def check(self, key: str) -> None:
        now = time.monotonic()
        recent = [t for t in self.failures.get(key, []) if now - t < self.window]
        self.failures[key] = recent
        if len(recent) >= self.limit:
            raise HTTPException(429, "Too many failed attempts, try again in a minute")

    def fail(self, key: str) -> None:
        self.failures.setdefault(key, []).append(time.monotonic())

    def reset(self, key: Optional[str] = None) -> None:
        if key is None:
            self.failures.clear()
        else:
            self.failures.pop(key, None)


limiter = LoginLimiter()


def make_token(user: User) -> str:
    return jwt.encode({"sub": str(user.id), "exp": utcnow() + timedelta(minutes=config.TOKEN_MINUTES)},
                      config.JWT_SECRET, algorithm="HS256")


def current_user(akms_session: Optional[str] = Cookie(None), db: Session = Depends(get_db)) -> User:
    if not akms_session:
        raise HTTPException(401, "Not signed in")
    try:
        user_id = int(jwt.decode(akms_session, config.JWT_SECRET, algorithms=["HS256"])["sub"])
    except (jwt.PyJWTError, KeyError, ValueError):
        raise HTTPException(401, "Session expired")
    user = db.get(User, user_id)
    if not user or not user.active:
        raise HTTPException(401, "Account disabled")
    return user


def require(permission: str):
    def dependency(user: User = Depends(current_user)) -> User:
        if user.role not in PERMISSIONS[permission]:
            raise HTTPException(403, f"Role '{user.role}' may not perform '{permission}'")
        return user

    return dependency


def csrf_guard(request: Request, x_requested_with: Optional[str] = Header(None)) -> None:
    """Cookie sessions + SameSite=Strict; unsafe methods also need a custom header a cross-site form cannot send."""
    if request.method not in ("GET", "HEAD", "OPTIONS") and x_requested_with != "akms":
        raise HTTPException(403, "Missing CSRF header")


def require_for_stream(permission: str):
    """Authorise a long-lived response with a short session of its own. A request-scoped session would stay
    checked out for as long as the stream is open and exhaust the connection pool."""
    check = require(permission)

    def dependency(akms_session: Optional[str] = Cookie(None)) -> None:
        with SessionLocal() as db:
            check(current_user(akms_session, db))

    return dependency
