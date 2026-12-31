import os
from pathlib import Path
from dotenv import load_dotenv

BASE_DIR = Path(__file__).resolve().parent
load_dotenv(BASE_DIR / ".env")

SECRET_KEY = os.getenv("JWT_SECRET", "")
if len(SECRET_KEY.encode()) < 32:
    raise RuntimeError("Set JWT_SECRET (at least 32 bytes), or run python setup_env.py first.")

DATABASE_URL = os.getenv("DATABASE_URL", "")
if not DATABASE_URL.startswith(("postgresql://", "postgres://")):
    raise RuntimeError("Set DATABASE_URL to a PostgreSQL connection URI in .env.")

FRONTEND_ORIGINS = [
    x.strip() for x in os.getenv(
        "FRONTEND_ORIGINS",
        "http://localhost:5173,http://127.0.0.1:5173",
    ).split(",") if x.strip()
]
ACCESS_TOKEN_MINUTES = 60
INVITATION_DAYS = 7
