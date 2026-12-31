import re
from datetime import datetime
from uuid import UUID
from typing import Literal

from pydantic import BaseModel, Field, field_validator

class EmailInput(BaseModel):
    email: str = Field(min_length=3, max_length=254)

    @field_validator("email")
    @classmethod
    def normalize_email(cls, value: str) -> str:
        value = value.strip().lower()
        if not re.fullmatch(r"[^\s@]+@[^\s@]+\.[^\s@]+", value):
            raise ValueError("유효한 이메일 형식이 아닙니다.")
        return value

class SignupInput(EmailInput):
    nickname: str = Field(min_length=1, max_length=30)
    password: str = Field(min_length=15, max_length=128)

    @field_validator("nickname")
    @classmethod
    def strip_nickname(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("닉네임을 입력하세요.")
        return value

class LoginInput(EmailInput):
    password: str = Field(min_length=1, max_length=128)

class UserResponse(BaseModel):
    id: UUID
    email: str
    nickname: str
    created_at: datetime

class LoginResponse(BaseModel):
    access_token: str
    token_type: Literal["bearer"] = "bearer"
    expires_in: int
    user: UserResponse

class MapCreate(BaseModel):
    name: str = Field(min_length=1, max_length=60)

    @field_validator("name")
    @classmethod
    def strip_name(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("지도 이름을 입력하세요.")
        return value

class MapSummary(BaseModel):
    id: UUID
    name: str
    owner_id: UUID
    created_at: datetime
    role: Literal["owner", "member"]
    member_count: int

class Member(BaseModel):
    user_id: UUID
    nickname: str
    role: Literal["owner", "member"]
    joined_at: datetime

class MapDetail(MapSummary):
    members: list[Member]

class InvitationResponse(BaseModel):
    id: UUID
    map_id: UUID
    code: str
    expires_at: datetime

class JoinInput(BaseModel):
    code: str = Field(min_length=30, max_length=100)

class InvitationStatus(BaseModel):
    id: UUID
    map_id: UUID
    expires_at: datetime
    status: Literal["revoked", "used", "expired", "active"]


class NewsArticle(BaseModel):
    id: UUID
    title: str
    url: str
    publisher: str
    published_at: datetime | None
    collected_at: datetime
    location_id: str
    location_name: str
    location_kind: Literal['country', 'city']
    country_code: str
    latitude: float
    longitude: float
    location_accuracy: Literal['representative'] = 'representative'


class NewsPage(BaseModel):
    items: list[NewsArticle]
    limit: int
    offset: int
    has_more: bool


class NewsRefresh(BaseModel):
    status: Literal['ok', 'partial', 'failed', 'busy', 'cooldown']
    feeds_succeeded: int
    feeds_failed: int
    inserted: int
    skipped: int
