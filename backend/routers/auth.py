from uuid import uuid4

import psycopg
from fastapi import APIRouter, Depends, HTTPException, status
from google.auth.exceptions import GoogleAuthError, TransportError
from google.auth.transport import requests as google_requests
from google.oauth2 import id_token

from config import ACCESS_TOKEN_MINUTES, GOOGLE_CLIENT_ID
from db import get_db
from schemas import (
    EmailInput, GoogleLoginInput, SignupInput, LoginInput, LoginResponse, UserResponse
)
from security import (
    hash_password, verify_password, create_access_token, current_user, DUMMY_HASH
)

router = APIRouter(prefix="/api/auth", tags=["Auth"])



def login_response(user: dict) -> dict:
    return {
        "access_token": create_access_token(user["id"]),
        "token_type": "bearer",
        "expires_in": ACCESS_TOKEN_MINUTES * 60,
        "user": {k: user[k] for k in ("id", "email", "nickname", "created_at")},
    }


def google_identity(credential: str) -> tuple[str, str, str]:
    if not GOOGLE_CLIENT_ID:
        raise HTTPException(503, "Google 로그인이 설정되지 않았습니다.")
    try:
        claims = id_token.verify_oauth2_token(
            credential, google_requests.Request(), GOOGLE_CLIENT_ID
        )
        sub = claims.get("sub")
        if not isinstance(sub, str) or not 1 <= len(sub) <= 255:
            raise ValueError("invalid sub")
        if claims.get("email_verified") is not True:
            raise ValueError("unverified email")
        email = EmailInput(email=claims.get("email")).email
    except TransportError:
        raise HTTPException(503, "Google 인증 서버에 연결할 수 없습니다.") from None
    except (ValueError, GoogleAuthError):
        raise HTTPException(401, "유효하지 않은 Google 인증 정보입니다.") from None

    display_name = claims.get("name")
    nickname = display_name.strip() if isinstance(display_name, str) else ""
    nickname = (nickname or email.split("@", 1)[0] or "Google 사용자")[:30]
    return sub, email, nickname


@router.post("/signup", response_model=UserResponse, status_code=status.HTTP_201_CREATED)
def signup(body: SignupInput, db: psycopg.Connection = Depends(get_db)):
    password_hash = hash_password(body.password)
    with db.transaction():
        user = db.execute(
            """INSERT INTO newsmap_app.users(id,email,nickname,password_hash)
               VALUES (%s,%s,%s,%s)
               ON CONFLICT (email) DO NOTHING
               RETURNING id,email,nickname,created_at""",
            (uuid4(), body.email, body.nickname, password_hash)
        ).fetchone()
        if user is None:
            raise HTTPException(409, "이미 가입된 이메일입니다.")
    return user


@router.post("/login", response_model=LoginResponse)
def login(body: LoginInput, db: psycopg.Connection = Depends(get_db)):
    user = db.execute(
        "SELECT * FROM newsmap_app.users WHERE email = %s", (body.email,)
    ).fetchone()
    stored_hash = user["password_hash"] if user else None
    valid = verify_password(body.password, stored_hash or DUMMY_HASH)
    if user is None or not stored_hash or not valid:
        raise HTTPException(
            401, "이메일 또는 비밀번호가 올바르지 않습니다.",
            headers={"WWW-Authenticate": "Bearer"}
        )
    return login_response(user)


@router.post("/google", response_model=LoginResponse)
def google_login(body: GoogleLoginInput, db: psycopg.Connection = Depends(get_db)):
    sub, email, nickname = google_identity(body.id_token)
    with db.transaction():
        user = db.execute(
            "SELECT id,email,nickname,created_at FROM newsmap_app.users WHERE google_sub = %s",
            (sub,)
        ).fetchone()
        if user is None:
            user = db.execute(
                """INSERT INTO newsmap_app.users(id,email,nickname,password_hash,google_sub)
                   VALUES (%s,%s,%s,NULL,%s)
                   ON CONFLICT DO NOTHING
                   RETURNING id,email,nickname,created_at""",
                (uuid4(), email, nickname, sub)
            ).fetchone()
            if user is None:
                # 동시 요청으로 이미 생성된 Google 계정인지 확인한다.
                user = db.execute(
                    "SELECT id,email,nickname,created_at FROM newsmap_app.users WHERE google_sub = %s",
                    (sub,)
                ).fetchone()
            if user is None:
                # 이메일이 같다는 이유로 기존 계정에 자동 연결하지 않는다.
                raise HTTPException(409, "이미 가입된 이메일입니다. 기존 계정으로 로그인한 뒤 Google 계정을 연결하세요.")
    return login_response(user)


@router.post("/google/link", response_model=UserResponse)
def link_google(
    body: GoogleLoginInput,
    user: dict = Depends(current_user),
    db: psycopg.Connection = Depends(get_db),
):
    sub, email, _ = google_identity(body.id_token)
    if email != user["email"]:
        raise HTTPException(409, "기존 계정과 Google 이메일이 일치해야 합니다.")
    try:
        with db.transaction():
            linked = db.execute(
                """UPDATE newsmap_app.users SET google_sub = %s
                   WHERE id = %s AND (google_sub IS NULL OR google_sub = %s)
                   RETURNING id,email,nickname,created_at""",
                (sub, user["id"], sub)
            ).fetchone()
            if linked is None:
                raise HTTPException(409, "다른 Google 계정이 이미 연결되어 있습니다.")
    except psycopg.errors.UniqueViolation:
        raise HTTPException(409, "이미 다른 사용자에게 연결된 Google 계정입니다.") from None
    return linked


@router.get("/me", response_model=UserResponse)
def me(user: dict = Depends(current_user)):
    return user
