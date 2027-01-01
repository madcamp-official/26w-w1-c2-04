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
    password: str = Field(min_length=8, max_length=128)

    @field_validator("nickname")
    @classmethod
    def strip_nickname(cls, value: str) -> str:

        value = value.strip()

        if not value:
            raise ValueError("닉네임을 입력하세요.")

        return value


class LoginInput(EmailInput):

    password: str = Field(min_length=1, max_length=128)


class GoogleLoginInput(BaseModel):
    id_token: str = Field(min_length=1, max_length=8192)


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


class ArticleLocation(BaseModel):

    location_id: str
    location_name: str

    location_kind: Literal[
        "country",
        "city",
        "admin1",
        "admin2"
    ]

    country_code: str

    admin1_code: str | None = None
    admin2_code: str | None = None

    latitude: float
    longitude: float

    location_accuracy: Literal[
        "representative"
    ] = "representative"


class NewsArticle(BaseModel):

    id: UUID
    title: str
    summary: str | None = None

    url: str
    publisher: str

    category: str | None
    image_url: str | None

    ingestion_source: str
    source_language: str | None = None

    story_id: UUID | None = None
    primary_location_id: str | None = None

    place_status: Literal[
        "resolved",
        "unresolved"
    ] = "unresolved"

    click_count: int = 0

    published_at: datetime | None
    observed_at: datetime | None
    collected_at: datetime

    locations: list[ArticleLocation]


class NewsPage(BaseModel):

    items: list[NewsArticle]
    limit: int
    offset: int
    has_more: bool