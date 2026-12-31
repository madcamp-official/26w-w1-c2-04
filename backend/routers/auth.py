from uuid import uuid4
import psycopg
from fastapi import APIRouter, Depends, HTTPException, status

from config import ACCESS_TOKEN_MINUTES
from db import get_db
from schemas import SignupInput, LoginInput, LoginResponse, UserResponse
from security import (hash_password, verify_password, create_access_token,
                      current_user, DUMMY_HASH)

router = APIRouter(prefix="/api/auth", tags=["Auth"])

@router.post("/signup", response_model=UserResponse, status_code=status.HTTP_201_CREATED)
def signup(body: SignupInput, db: psycopg.Connection = Depends(get_db)):
    password_hash = hash_password(body.password)
    with db.transaction():
        user = db.execute(
            """INSERT INTO history_app.users(id,email,nickname,password_hash)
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
        "SELECT * FROM history_app.users WHERE email = %s", (body.email,)
    ).fetchone()
    valid = verify_password(body.password, user["password_hash"] if user else DUMMY_HASH)
    if user is None or not valid:
        raise HTTPException(401, "이메일 또는 비밀번호가 올바르지 않습니다.",
                            headers={"WWW-Authenticate": "Bearer"})
    return {
        "access_token": create_access_token(user["id"]),
        "token_type": "bearer",
        "expires_in": ACCESS_TOKEN_MINUTES * 60,
        "user": {k:user[k] for k in ("id","email","nickname","created_at")},
    }

@router.get("/me", response_model=UserResponse)
def me(user: dict = Depends(current_user)):
    return user
