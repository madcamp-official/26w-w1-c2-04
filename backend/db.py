from collections.abc import Generator
from pathlib import Path

import psycopg
from psycopg.rows import dict_row
from config import DATABASE_URL

def connect() -> psycopg.Connection:
    # Explicit transactions for writes; simple SELECTs do not hold transactions open.
    # Disable automatic preparation for compatibility with hosted poolers.
    return psycopg.connect(
        DATABASE_URL,
        autocommit=True,
        row_factory=dict_row,
        connect_timeout=10,
        prepare_threshold=None,
    )

def init_db() -> None:
    sql = (Path(__file__).resolve().parent / "schema.sql").read_text(encoding="utf-8")
    with connect() as db:
        with db.transaction():
            # Serialize schema initialization when multiple app processes start.
            db.execute("SELECT pg_advisory_xact_lock(20463195)")
            # This bundled static file contains ordinary DDL statements.
            for statement in sql.split(";"):
                if statement.strip():
                    db.execute(statement)

def get_db() -> Generator[psycopg.Connection, None, None]:
    with connect() as db:
        yield db
