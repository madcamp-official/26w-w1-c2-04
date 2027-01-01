import os
from pathlib import Path
from dotenv import load_dotenv

BASE_DIR = Path(__file__).resolve().parent
load_dotenv(BASE_DIR / ".env")

SECRET_KEY = os.getenv("JWT_SECRET", "")
DATABASE_URL = os.getenv("DATABASE_URL", "")

if len(SECRET_KEY.encode()) < 32:
    raise RuntimeError("Set JWT_SECRET or run python setup_env.py")

if not DATABASE_URL.startswith(("postgresql://", "postgres://")):
    raise RuntimeError("Set DATABASE_URL to a PostgreSQL URI")


def csv_env(key, default=""):
    return [
        x.strip()
        for x in os.getenv(key, default).split(",")
        if x.strip()
    ]


FRONTEND_ORIGINS = csv_env(
    "FRONTEND_ORIGINS",
    "http://localhost:5173,http://127.0.0.1:5173"
)

ACCESS_TOKEN_MINUTES = 60
GOOGLE_CLIENT_ID = os.getenv("GOOGLE_CLIENT_ID", "").strip()

NEWS_RSS_URLS = csv_env(
    "NEWS_RSS_URLS",
    ",".join([
        "https://www.yna.co.kr/rss/international.xml",
        "https://www.yna.co.kr/rss/local.xml",
        "https://www.yna.co.kr/rss/society.xml"
    ])
)

NEWS_POLL_SECONDS = int(
    os.getenv("NEWS_POLL_SECONDS", "1800")
)

if NEWS_POLL_SECONDS != 0 and NEWS_POLL_SECONDS < 300:
    raise RuntimeError(
        "NEWS_POLL_SECONDS must be 0 or >= 300"
    )

GDELT_ENABLED = os.getenv("GDELT_ENABLED", "1") == "1"

GDELT_REQUEST_GAP = max(
    5,
    int(os.getenv("GDELT_REQUEST_GAP", "10"))
)

GDELT_FILES_PER_CYCLE = max(
    1,
    min(96, int(os.getenv("GDELT_FILES_PER_CYCLE", "48")))
)

GDELT_API_URL = "https://api.gdeltproject.org/api/v2/doc/doc"