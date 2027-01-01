import argparse
import html
import io
import re
import zipfile

from datetime import datetime, timezone
from uuid import uuid4

import httpx

from db import connect
from news import article_url
from news_locations import locate_all
from news_categories import classify_category


BASE_URL = "https://data.gdeltproject.org/gdeltv2"

MAX_DOWNLOAD_BYTES = 64 * 1024 * 1024
MAX_EXTRACT_BYTES = 256 * 1024 * 1024

TITLE_PATTERN = re.compile(
    r"<PAGE_TITLE>(.*?)</PAGE_TITLE>",
    re.DOTALL
)


def download_archive(timestamp):

    url = f"{BASE_URL}/{timestamp}.gkg.csv.zip"

    print(f"Downloading: {url}")

    buffer = io.BytesIO()

    with httpx.stream(
        "GET",
        url,
        timeout=120,
        follow_redirects=True
    ) as response:

        response.raise_for_status()

        for chunk in response.iter_bytes():

            buffer.write(chunk)

            if buffer.tell() > MAX_DOWNLOAD_BYTES:
                raise ValueError("Archive is too large")

    print(
        f"Downloaded: "
        f"{buffer.tell() / 1024 / 1024:.2f} MB"
    )

    buffer.seek(0)

    return buffer


def iter_articles(buffer):

    with zipfile.ZipFile(buffer) as archive:

        files = [
            item for item in archive.infolist()
            if item.filename.endswith(".gkg.csv")
        ]

        if not files:
            raise ValueError("GKG CSV file not found")

        info = files[0]

        if info.file_size > MAX_EXTRACT_BYTES:
            raise ValueError("Extracted file is too large")

        with archive.open(info) as raw:
            with io.TextIOWrapper(
                raw,
                encoding="utf-8",
                errors="replace"
            ) as stream:

                for line in stream:

                    fields = line.rstrip(
                        "\r\n"
                    ).split("\t")

                    if len(fields) < 27:
                        continue

                    if fields[2] != "1":
                        continue

                    publisher = fields[3]
                    url = article_url(fields[4])

                    if not url:
                        continue

                    match = TITLE_PATTERN.search(
                        fields[26]
                    )

                    if not match:
                        continue

                    title = html.unescape(
                        match.group(1)
                    ).strip()

                    if not title:
                        continue

                    locations = locate_all(title)

                    if not locations:
                        continue

                    # GKG V1Themes 주제 메타데이터
                    themes = fields[7]

                    category = classify_category(
                        title,
                        themes=themes
                    )

                    yield {
                        "title": title,
                        "publisher": publisher,
                        "url": url,
                        "summary": None,
                        "category": category,
                        "themes": themes,
                        "locations": locations
                    }


def collect_archive(timestamp, limit=100):

    if limit <= 0:
        raise ValueError("Limit must be positive")

    observed_at = datetime.strptime(
        timestamp,
        "%Y%m%d%H%M%S"
    ).replace(tzinfo=timezone.utc)

    if (
        observed_at.minute % 15 != 0
        or observed_at.second != 0
    ):
        raise ValueError(
            "Timestamp must be a 15-minute interval"
        )

    buffer = download_archive(timestamp)

    matched = 0
    inserted = 0
    duplicates = 0
    enriched = 0

    with connect() as db:
        with db.transaction():

            for article in iter_articles(buffer):

                matched += 1

                article_id = uuid4()

                result = db.execute(
                    """
                    INSERT INTO newsmap_app.news_articles (
                        id,
                        url,
                        title,
                        summary,
                        publisher,
                        category,
                        gdelt_themes,
                        ingestion_source,
                        observed_at
                    )
                    VALUES (
                        %s, %s, %s, %s, %s,
                        %s, %s, %s, %s
                    )

                    ON CONFLICT (url) DO NOTHING

                    RETURNING id
                    """,
                    (
                        article_id,
                        article["url"],
                        article["title"],
                        article["summary"],
                        article["publisher"],
                        article["category"],
                        article["themes"],
                        "gdelt",
                        observed_at
                    )
                ).fetchone()

                if result is None:

                    duplicates += 1

                    if article["themes"]:

                        updated = db.execute(
                            """
                            UPDATE newsmap_app.news_articles

                            SET gdelt_themes = %s,

                                category = CASE
                                    WHEN ingestion_source = 'gdelt'
                                        OR category IS NULL
                                        OR category = 'other'
                                    THEN %s
                                    ELSE category
                                END

                            WHERE url = %s
                            """,
                            (
                                article["themes"],
                                article["category"],
                                article["url"]
                            )
                        )

                        enriched += updated.rowcount

                else:

                    for location in article["locations"]:

                        db.execute(
                            """
                            INSERT INTO newsmap_app.article_locations (
                                article_id,
                                location_id,
                                location_name,
                                location_kind,
                                country_code,
                                admin1_code,
                                latitude,
                                longitude
                            )
                            VALUES (
                                %s, %s, %s, %s,
                                %s, %s, %s, %s
                            )
                            ON CONFLICT DO NOTHING
                            """,
                            (
                                article_id,
                                location.id,
                                location.name,
                                location.kind,
                                location.country_code,
                                location.admin1_code,
                                location.latitude,
                                location.longitude
                            )
                        )

                    inserted += 1

                if matched >= limit:
                    break

    return {
        "status": "ok",
        "timestamp": timestamp,
        "matched": matched,
        "inserted": inserted,
        "duplicates": duplicates,
        "enriched": enriched
    }


if __name__ == "__main__":

    parser = argparse.ArgumentParser()

    parser.add_argument(
        "--timestamp",
        required=True
    )

    parser.add_argument(
        "--limit",
        type=int,
        default=100
    )

    args = parser.parse_args()

    if args.limit <= 0:
        parser.error("--limit must be positive")

    try:
        print(
            collect_archive(
                args.timestamp,
                args.limit
            )
        )

    except (
        httpx.HTTPError,
        zipfile.BadZipFile,
        ValueError
    ) as error:

        raise SystemExit(
            f"GKG collection failed: {error}"
        )