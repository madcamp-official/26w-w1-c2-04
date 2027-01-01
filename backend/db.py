from collections.abc import Generator
from pathlib import Path

import psycopg
from psycopg.rows import dict_row

from config import DATABASE_URL


def connect() -> psycopg.Connection:

    return psycopg.connect(
        DATABASE_URL,
        autocommit=True,
        row_factory=dict_row,
        connect_timeout=10,
        prepare_threshold=None
    )


def init_db():

    from pipeline import seed_places
    from news_clustering import LOCK_ID

    with connect() as db, db.transaction():

        db.execute(
            "SELECT pg_advisory_xact_lock(20463195)"
        )

        db.execute(
            "SELECT pg_advisory_xact_lock(%s)",
            (LOCK_ID,)
        )

        for name in ("schema.sql", "upgrade_v3.sql", "reports_upgrade.sql"):

            sql = (
                Path(__file__)
                .with_name(name)
                .read_text(encoding="utf-8")
            )

            for statement in sql.split(";"):

                if statement.strip():
                    db.execute(statement)

        seed_places(db)


def get_db() -> Generator[psycopg.Connection, None, None]:

    with connect() as db:
        yield db


def init_reports() -> None:
    """웹 서버도 신고 스키마를 준비한다. 기존 신고 데이터는 유지한다."""
    sql = Path(__file__).with_name('reports_upgrade.sql').read_text(encoding='utf-8')
    with connect() as db, db.transaction():
        db.execute('SELECT pg_advisory_xact_lock(20463195)')
        for statement in sql.split(';'):
            if statement.strip():
                db.execute(statement)
