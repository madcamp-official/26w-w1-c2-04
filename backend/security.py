from datetime import datetime, timedelta, timezone
import hashlib
import hmac
import secrets
from uuid import UUID

import psycopg

import jwt
from fastapi import Depends, HTTPException
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

from config import SECRET_KEY, ACCESS_TOKEN_MINUTES
from db import get_db

# OWASP-listed scrypt setting (32 MiB, N=2**15, r=8, p=3).
# Random salt and constant-time digest comparison; never store plaintext passwords.
def _scrypt(password: str, salt: bytes) -> bytes:
    return hashlib.scrypt(password.encode("utf-8"), salt=salt, n=2**15, r=8, p=3, maxmem=64*1024*1024, dklen=32)

def hash_password(password: str) -> str:
    salt = secrets.token_bytes(16)
    return f"scrypt-v1:{salt.hex()}:{_scrypt(password, salt).hex()}"

def verify_password(password: str, stored: str) -> bool:
    try:
        scheme, salt_hex, hash_hex = stored.split(":")
        if scheme != "scrypt-v1":
            return False
        actual = _scrypt(password, bytes.fromhex(salt_hex))
        return hmac.compare_digest(actual, bytes.fromhex(hash_hex))
    except (ValueError, TypeError):
        return False

# Avoid doing no password-hash work for a non-existent account.
DUMMY_HASH = hash_password(secrets.token_hex(16))
bearer = HTTPBearer(auto_error=False)

def now() -> datetime:
    return datetime.now(timezone.utc)

def timestamp() -> datetime:
    return now()

def create_access_token(user_id: UUID | str) -> str:
    t = now()
    return jwt.encode({
        "sub": str(user_id),
        "iat": t,
        "exp": t + timedelta(minutes=ACCESS_TOKEN_MINUTES),
        "iss": "history-explorer-api",
        "aud": "history-explorer-client",
    }, SECRET_KEY, algorithm="HS256")

def unauthorized() -> HTTPException:
    return HTTPException(401, "로그인이 필요하거나 토큰이 만료되었습니다.",
                         headers={"WWW-Authenticate": "Bearer"})

def current_user(
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer),
    db: psycopg.Connection = Depends(get_db),
) -> dict:
    if not credentials or credentials.scheme.lower() != "bearer":
        raise unauthorized()
    try:
        data = jwt.decode(
            credentials.credentials,
            SECRET_KEY,
            algorithms=["HS256"],
            issuer="history-explorer-api",
            audience="history-explorer-client",
            options={"require": ["sub", "iat", "exp", "iss", "aud"]},
        )
        uid = UUID(data["sub"])
    except (jwt.InvalidTokenError, ValueError, TypeError):
        raise unauthorized() from None
    user = db.execute(
        "SELECT id,email,nickname,created_at FROM history_app.users WHERE id = %s", (uid,)
    ).fetchone()
    if user is None:
        raise unauthorized()
    return user
