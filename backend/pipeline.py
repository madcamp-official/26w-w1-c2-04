import re
from uuid import uuid4

from news_locations import LOCATIONS, BY_ID, locate_all
from news_clustering import LOCK_ID, assign_story


def source_language(title, declared=""):

    declared = (
        declared or ""
    ).strip().lower().replace("_", "-")

    if (
        declared in ("ko", "kor", "kr")
        or declared.startswith("ko-")
    ):
        return "kor"

    if (
        declared in ("en", "eng")
        or declared.startswith("en-")
    ):
        return "eng"

    if re.search("[가-힣]", title or ""):
        return "kor"

    return "und"


def seed_places(db):

    order = {
        "country": 0,
        "admin1": 1,
        "city": 1,
        "admin2": 2
    }

    with db.cursor() as cursor:

        cursor.executemany("""
            INSERT INTO newsmap_app.geo_places (
                id, name, kind, parent_id,
                country_code, admin1_code,
                admin2_code, map_region_code,
                latitude, longitude
            )
            VALUES (
                %s, %s, %s, %s, %s,
                %s, %s, %s, %s, %s
            )

            ON CONFLICT (id) DO UPDATE SET
                name = EXCLUDED.name,
                kind = EXCLUDED.kind,
                parent_id = EXCLUDED.parent_id,
                country_code = EXCLUDED.country_code,
                admin1_code = EXCLUDED.admin1_code,
                admin2_code = EXCLUDED.admin2_code,
                map_region_code = EXCLUDED.map_region_code,
                latitude = EXCLUDED.latitude,
                longitude = EXCLUDED.longitude

        """, [
            (
                p.id, p.name, p.kind, p.parent_id,
                p.country_code, p.admin1_code,
                p.admin2_code,
                p.admin1_code or p.country_code,
                p.latitude, p.longitude
            )
            for p in sorted(
                LOCATIONS,
                key=lambda p: order[p.kind]
            )
        ])


def replace_locations(db, article_id, title, locations):

    # 관리자 승인으로 지정한 위치는 자동 수집기가 덮어쓰지 않는다.
    state = db.execute(
        "SELECT manual_override FROM newsmap_app.news_articles WHERE id = %s",
        (article_id,)
    ).fetchone()
    if state and state["manual_override"]:
        return

    known = {
        p.id: p
        for p in locations
        if p.id in BY_ID
    }

    headline = [
        p
        for p in locate_all(title)
        if p.id in known
    ]

    if len(headline) == 1:
        primary = headline[0].id

    elif not headline and len(known) == 1:
        primary = next(iter(known))

    else:
        primary = None

    db.execute("""
        DELETE FROM newsmap_app.article_locations
        WHERE article_id = %s
    """, (article_id,))

    if known:

        with db.cursor() as cursor:

            cursor.executemany("""
                INSERT INTO newsmap_app.article_locations (
                    article_id, location_id, location_name,
                    location_kind, country_code,
                    admin1_code, admin2_code,
                    latitude, longitude
                )
                VALUES (
                    %s, %s, %s, %s, %s,
                    %s, %s, %s, %s
                )
            """, [
                (
                    article_id,
                    p.id,
                    p.name,
                    p.kind,
                    p.country_code,
                    p.admin1_code,
                    p.admin2_code,
                    p.latitude,
                    p.longitude
                )
                for p in known.values()
            ])

    db.execute("""
        UPDATE newsmap_app.news_articles
        SET
            primary_location_id = %s,
            place_status = %s
        WHERE id = %s
    """, (
        primary,
        "resolved" if known else "unresolved",
        article_id
    ))


def save_article(db, article, source, observed_at=None):

    db.execute(
        "SELECT pg_advisory_xact_lock(%s)",
        (LOCK_ID,)
    )

    row = db.execute("""
        INSERT INTO newsmap_app.news_articles (
            id, url, title, summary,
            publisher, category, gdelt_themes,
            ingestion_source, source_language,
            published_at, observed_at
        )
        VALUES (
            %s, %s, %s, %s,
            %s, %s, %s, %s, %s,
            %s, %s
        )

        ON CONFLICT (url) DO NOTHING
        RETURNING id

    """, (
        uuid4(),
        article["url"],
        article["title"],
        article.get("summary"),
        article["publisher"],
        article["category"],
        article.get("themes"),
        source,
        article["source_language"],
        article.get("published_at"),
        observed_at
    )).fetchone()

    inserted = bool(row)

    if not row:

        row = db.execute("""
            SELECT
                id, title,
                ingestion_source,
                source_language

            FROM newsmap_app.news_articles
            WHERE url = %s

            FOR UPDATE

        """, (article["url"],)).fetchone()

        if (
            source == "gdelt"
            and row["ingestion_source"] == "rss"
            and row["source_language"] == "kor"
        ):

            db.execute("""
                UPDATE newsmap_app.news_articles

                SET
                    gdelt_themes = COALESCE(
                        gdelt_themes,
                        NULLIF(%s, '')
                    ),

                    observed_at = COALESCE(
                        observed_at,
                        %s
                    )

                WHERE id = %s

            """, (
                article.get("themes"),
                observed_at,
                row["id"]
            ))

            assign_story(db, row["id"])

            return False

        db.execute("""
            UPDATE newsmap_app.news_articles

            SET
                title = %s,
                publisher = %s,
                category = %s,
                ingestion_source = %s,
                source_language = %s,

                summary = COALESCE(
                    %s, summary
                ),

                gdelt_themes = COALESCE(
                    NULLIF(%s, ''),
                    gdelt_themes
                ),

                published_at = COALESCE(
                    %s, published_at
                ),

                observed_at = LEAST(
                    observed_at, %s
                )

            WHERE id = %s

        """, (
            article["title"],
            article["publisher"],
            article["category"],
            source,
            article["source_language"],
            article.get("summary"),
            article.get("themes"),
            article.get("published_at"),
            observed_at,
            row["id"]
        ))

    replace_locations(
        db,
        row["id"],
        article["title"],
        article["locations"]
    )

    assign_story(db, row["id"])

    return inserted