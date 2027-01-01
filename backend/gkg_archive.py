import argparse
import html
import io
import re
import tempfile
import zipfile

from datetime import datetime, timezone
from email.utils import parsedate_to_datetime

import httpx

from db import connect, init_db
from news import article_url
from news_categories import classify_category
from news_locations import locate_all
from pipeline import save_article


BASE_URL = "https://data.gdeltproject.org/gdeltv2"
LOCK_ID = 20463196

MAX_DOWNLOAD_BYTES = 128 * 1024 * 1024
MAX_EXTRACT_BYTES = 512 * 1024 * 1024

TITLE_PATTERN = re.compile(
    r"<PAGE_TITLE>(.*?)</PAGE_TITLE>",
    re.DOTALL
)

KOREAN_PATTERN = re.compile(
    r"(?:^|;)\s*srclc:\s*kor\s*(?:;|$)",
    re.I
)


def archive_datetime(timestamp):

    if not re.fullmatch(r"\d{14}", timestamp):
        raise ValueError("Timestamp must be YYYYMMDDHHMMSS")

    value = datetime.strptime(
        timestamp, "%Y%m%d%H%M%S"
    ).replace(tzinfo=timezone.utc)

    if value.minute % 15 or value.second:
        raise ValueError("Timestamp must be a 15-minute interval")

    return value


def download_archive(timestamp):

    url = (
        f"{BASE_URL}/{timestamp}"
        ".translation.gkg.csv.zip"
    )

    print("Downloading:", url, flush=True)

    buffer = tempfile.SpooledTemporaryFile(
        max_size=8 * 1024 * 1024
    )

    try:

        with httpx.stream(
            "GET", url,
            timeout=120,
            follow_redirects=True
        ) as response:

            response.raise_for_status()

            for chunk in response.iter_bytes():

                if (
                    buffer.tell() + len(chunk)
                    > MAX_DOWNLOAD_BYTES
                ):
                    raise ValueError("Archive too large")

                buffer.write(chunk)

        print(
            f"Downloaded: {buffer.tell() / 1024 / 1024:.2f} MB"
        )

        buffer.seek(0)

        return buffer

    except BaseException:

        buffer.close()
        raise


def iter_articles(buffer, stats):

    with zipfile.ZipFile(buffer) as archive:

        files = [
            item for item in archive.infolist()
            if item.filename.endswith(".gkg.csv")
        ]

        if len(files) != 1:
            raise ValueError("Expected one GKG CSV file")

        if files[0].file_size > MAX_EXTRACT_BYTES:
            raise ValueError("Extracted file too large")

        with archive.open(files[0]) as raw:

            with io.TextIOWrapper(
                raw,
                encoding="utf-8",
                errors="replace"
            ) as stream:

                for line in stream:

                    stats["scanned"] += 1

                    fields = line.rstrip("\r\n").split("\t")

                    if len(fields) < 27 or fields[2] != "1":
                        continue

                    if not KOREAN_PATTERN.search(fields[25]):
                        continue

                    stats["korean"] += 1

                    url = article_url(fields[4])

                    match = TITLE_PATTERN.search(fields[26])

                    title = (
                        html.unescape(match.group(1)).strip()[:1000]
                        if match else ""
                    )

                    if not url or not title:
                        stats["skipped"] += 1
                        continue

                    locations = locate_all(title)

                    # 제목에서 장소를 찾지 못한 경우
                    # GDELT 지리정보 메타데이터 활용
                    if not locations:

                        names = [
                            part.split("#")[1]

                            for part in fields[10].split(";")

                            if len(part.split("#")) >= 2
                        ]

                        locations = locate_all(
                            "; ".join(names)
                        )

                    if not locations:
                        stats["without_location"] += 1

                    themes = fields[7]

                    yield {
                        "url": url,
                        "title": title,
                        "publisher": fields[3][:200] or "Unknown",
                        "source_language": "kor",
                        "category": classify_category(
                            title, themes=themes
                        ),
                        "themes": themes,
                        "locations": locations
                    }


def retry_seconds(error, attempts):

    if isinstance(error, httpx.HTTPStatusError):

        status = error.response.status_code

        if status == 429:

            header = error.response.headers.get(
                "Retry-After", ""
            )

            try:
                return max(1800, int(header))

            except ValueError:

                try:

                    target = parsedate_to_datetime(header)

                    if target.tzinfo is None:
                        target = target.replace(tzinfo=timezone.utc)

                    return max(
                        1800,
                        int((
                            target - datetime.now(timezone.utc)
                        ).total_seconds()) + 1
                    )

                except (TypeError, ValueError, AttributeError, OverflowError):
                    return 1800

        if status == 404:
            return 900

    return min(3600, 60 * 2 ** min(attempts, 6))


def collect_archive(timestamp):

    observed_at = archive_datetime(timestamp)

    stats = dict(
        scanned=0,
        korean=0,
        inserted=0,
        duplicates=0,
        skipped=0,
        without_location=0
    )

    with connect() as db:

        if not db.execute(
            "SELECT pg_try_advisory_lock(%s) AS acquired",
            (LOCK_ID,)
        ).fetchone()["acquired"]:

            return {
                "status": "busy",
                "timestamp": timestamp
            }

        try:

            rate_limit = db.execute("""
                SELECT MAX(next_retry_at) AS until

                FROM newsmap_app.gdelt_batches

                WHERE file_kind = 'translation'
                  AND status = 'failed'
                  AND error_message LIKE 'HTTP 429:%'
                  AND next_retry_at > NOW()

            """).fetchone()["until"]

            if rate_limit:

                return {
                    "status": "rate_limited",
                    "retry_at": rate_limit.isoformat()
                }

            state = db.execute("""
                SELECT status, next_retry_at

                FROM newsmap_app.gdelt_batches

                WHERE archive_at = %s
                  AND file_kind = 'translation'

            """, (observed_at,)).fetchone()

            if state and state["status"] == "completed":

                return {
                    "status": "already_completed",
                    "timestamp": timestamp
                }

            if (
                state
                and state["next_retry_at"]
                and state["next_retry_at"] > datetime.now(timezone.utc)
            ):

                return {
                    "status": "deferred",
                    "timestamp": timestamp
                }

            attempts = db.execute("""
                INSERT INTO newsmap_app.gdelt_batches AS b (
                    archive_at, file_kind,
                    status, attempts, started_at
                )
                VALUES (
                    %s, 'translation', 'running', 1, NOW()
                )

                ON CONFLICT (archive_at, file_kind)
                DO UPDATE SET
                    status = 'running',
                    attempts = b.attempts + 1,
                    started_at = NOW(),
                    finished_at = NULL,
                    next_retry_at = NULL,
                    error_message = NULL

                RETURNING attempts

            """, (observed_at,)).fetchone()["attempts"]

            try:

                with download_archive(timestamp) as buffer:

                    with db.transaction():

                        for article in iter_articles(buffer, stats):

                            inserted = save_article(
                                db,
                                article,
                                "gdelt",
                                observed_at
                            )

                            key = (
                                "inserted" if inserted
                                else "duplicates"
                            )

                            stats[key] += 1

                        db.execute("""
                            UPDATE newsmap_app.gdelt_batches

                            SET
                                status = 'completed',
                                finished_at = NOW(),

                                scanned_count = %s,
                                korean_count = %s,
                                inserted_count = %s,
                                duplicate_count = %s,
                                skipped_count = %s,
                                without_location_count = %s,

                                error_message = NULL,
                                next_retry_at = NULL

                            WHERE archive_at = %s
                              AND file_kind = 'translation'

                        """, (
                            stats["scanned"],
                            stats["korean"],
                            stats["inserted"],
                            stats["duplicates"],
                            stats["skipped"],
                            stats["without_location"],
                            observed_at
                        ))

                return {
                    "status": "ok",
                    "timestamp": timestamp,
                    **stats
                }

            except Exception as error:

                code = (
                    error.response.status_code
                    if isinstance(error, httpx.HTTPStatusError)
                    else None
                )

                detail = (
                    f"HTTP {code}: archive request"
                    if code
                    else type(error).__name__
                )

                delay = retry_seconds(error, attempts)

                db.execute("""
                    UPDATE newsmap_app.gdelt_batches

                    SET
                        status = 'failed',
                        finished_at = NOW(),
                        error_message = %s,

                        scanned_count = %s,
                        korean_count = %s,
                        inserted_count = 0,
                        duplicate_count = 0,
                        skipped_count = %s,
                        without_location_count = %s,

                        next_retry_at = NOW()
                            + (%s * INTERVAL '1 second')

                    WHERE archive_at = %s
                      AND file_kind = 'translation'

                """, (
                    detail,
                    stats["scanned"],
                    stats["korean"],
                    stats["skipped"],
                    stats["without_location"],
                    delay,
                    observed_at
                ))

                return {
                    "status": (
                        "rate_limited"
                        if code == 429 else "failed"
                    ),
                    "timestamp": timestamp,
                    "error": detail,
                    "retry_seconds": delay
                }

        finally:

            db.execute(
                "SELECT pg_advisory_unlock(%s)",
                (LOCK_ID,)
            )


if __name__ == "__main__":

    parser = argparse.ArgumentParser()
    parser.add_argument("--timestamp", required=True)
    args = parser.parse_args()

    init_db()

    print(collect_archive(args.timestamp))