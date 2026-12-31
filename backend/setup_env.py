"""Create a new private local env (does not overwrite an existing env)."""
from pathlib import Path
import secrets

path = Path(__file__).resolve().parent / ".env"
if path.exists():
    print(".env already exists; left it unchanged. Check that DATABASE_URL is set to PostgreSQL.")
else:
    password = secrets.token_hex(24)
    with path.open("x", encoding="utf-8") as f:
        f.write(
            f"JWT_SECRET={secrets.token_hex(32)}\n"
            f"POSTGRES_PASSWORD={password}\n"
            f"DATABASE_URL=postgresql://history:{password}@127.0.0.1:5432/history\n"
            "FRONTEND_ORIGINS=http://localhost:5173,http://127.0.0.1:5173\n"
        )
    print("Created .env for local PostgreSQL. Never commit it to Git.")
