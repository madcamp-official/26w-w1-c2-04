import os
from pathlib import Path

from dotenv import load_dotenv


BASE_DIR = Path(__file__).resolve().parent

load_dotenv(BASE_DIR / ".env")


# JWT 설정
SECRET_KEY = os.getenv("JWT_SECRET", "")

if len(SECRET_KEY.encode()) < 32:
    raise RuntimeError(
        "Set JWT_SECRET (at least 32 bytes), "
        "or run python setup_env.py first."
    )


# PostgreSQL 설정
DATABASE_URL = os.getenv("DATABASE_URL", "")

if not DATABASE_URL.startswith(
    ("postgresql://", "postgres://")
):
    raise RuntimeError(
        "Set DATABASE_URL to a PostgreSQL connection URI in .env."
    )


# 프론트엔드 CORS 설정
FRONTEND_ORIGINS = [
    value.strip()
    for value in os.getenv(
        "FRONTEND_ORIGINS",
        "http://localhost:5173,http://127.0.0.1:5173"
    ).split(",")
    if value.strip()
]


ACCESS_TOKEN_MINUTES = 60


# RSS 뉴스 수집처
DEFAULT_RSS_URLS = [
    "https://www.yna.co.kr/rss/international.xml",
    "https://www.yna.co.kr/rss/local.xml",
    "https://www.yna.co.kr/rss/society.xml",
    "https://feeds.bbci.co.uk/news/world/rss.xml"
]


NEWS_RSS_URLS = [
    value.strip()
    for value in os.getenv(
        "NEWS_RSS_URLS",
        ",".join(DEFAULT_RSS_URLS)
    ).split(",")
    if value.strip()
]


# 뉴스 자동 수집 주기
NEWS_POLL_SECONDS = int(
    os.getenv("NEWS_POLL_SECONDS", "1800")
)

if NEWS_POLL_SECONDS != 0 and NEWS_POLL_SECONDS < 300:
    raise RuntimeError(
        "NEWS_POLL_SECONDS must be 0 or at least 300."
    )


# GDELT API 설정
GDELT_API_URL = "https://api.gdeltproject.org/api/v2/doc/doc"