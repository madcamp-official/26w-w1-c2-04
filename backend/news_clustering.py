import math
import re
import unicodedata

from collections import Counter
from datetime import timedelta
from uuid import uuid4


LOCK_ID = 20463201

ARTICLE_DATE = """
    COALESCE(published_at, observed_at, collected_at)
"""


def normalized(title):

    title = unicodedata.normalize(
        "NFKC",
        title or ""
    ).casefold()

    title = re.sub(
        r"\[(?:속보|종합|단독|사진|영상)\]|\((?:종합|속보)\d*\)",
        "",
        title
    )

    return " ".join(
        re.findall(r"[가-힣a-z0-9]+", title)
    )


def features(title):

    text = normalized(title).replace(" ", "")

    return Counter(
        text[i:i+n]
        for n in (2, 3)
        for i in range(len(text) - n + 1)
    )


def similarities(title, titles):

    docs = [
        features(title),
        *(features(t) for t in titles)
    ]

    df = Counter(
        key
        for doc in docs
        for key in doc
    )

    vectors = [
        {
            key: (1 + math.log(value))
            * (1 + math.log(
                (1 + len(docs)) / (1 + df[key])
            ))
            for key, value in doc.items()
        }
        for doc in docs
    ]

    a = vectors[0]

    def norm(vector):
        return math.sqrt(
            sum(value * value for value in vector.values())
        )

    return [
        sum(
            a.get(key, 0) * value
            for key, value in b.items()
        ) / (norm(a) * norm(b))
        if norm(a) and norm(b)
        else 0.0

        for b in vectors[1:]
    ]


def compatible(a, b):

    if (
        a["countries"]
        and b["countries"]
        and not set(a["countries"]) & set(b["countries"])
    ):
        return False

    if (
        a["regions"]
        and b["regions"]
        and not set(a["regions"]) & set(b["regions"])
    ):
        return False

    return True


def choose_story(article, candidates):

    scores = similarities(
        article["title"],
        [candidate["title"] for candidate in candidates]
    )

    ranked = []

    for candidate, score in zip(candidates, scores):

        if not compatible(article, candidate):
            continue

        if (
            article["category"] not in ("other", None)
            and candidate["category"] not in ("other", None)
            and article["category"] != candidate["category"]
        ):
            continue

        same = (
            normalized(article["title"])
            == normalized(candidate["title"])
        )

        length = len(
            normalized(article["title"]).replace(" ", "")
        )

        threshold = (
            0.60
            if article["countries"] and candidate["countries"]
            else 0.72
        )

        if length >= 12 and (same or score >= threshold):

            ranked.append((
                1.0 if same else score,
                str(candidate["story_id"]),
                candidate["story_id"]
            ))

    return max(ranked)[2] if ranked else None


def refresh_story(db, story_id):

    db.execute("""
        WITH members AS (
            SELECT *,
                COALESCE(
                    published_at,
                    observed_at,
                    collected_at
                ) AS t

            FROM newsmap_app.news_articles

            WHERE story_id = %s
              AND source_language = 'kor'

        ), rep AS (

            SELECT title, category
            FROM members
            ORDER BY click_count DESC, t DESC, id
            LIMIT 1

        ), ranked AS (

            SELECT
                primary_location_id,
                COUNT(*) AS n

            FROM members

            WHERE primary_location_id IS NOT NULL

            GROUP BY primary_location_id
            ORDER BY n DESC, primary_location_id

        ), choice AS (

            SELECT
                CASE WHEN COUNT(*) = 1
                    THEN MIN(primary_location_id)
                END AS place

            FROM ranked

            WHERE n = (SELECT MAX(n) FROM ranked)

        )

        UPDATE newsmap_app.stories s

        SET
            title = rep.title,
            category = rep.category,
            first_reported_at = (
                SELECT MIN(t) FROM members
            ),
            last_reported_at = (
                SELECT MAX(t) FROM members
            ),
            primary_location_id = choice.place,
            place_status = CASE
                WHEN choice.place IS NULL
                THEN 'unresolved'
                ELSE 'resolved'
            END

        FROM rep, choice
        WHERE s.id = %s

    """, (story_id, story_id))


def assign_story(db, article_id):

    db.execute(
        "SELECT pg_advisory_xact_lock(%s)",
        (LOCK_ID,)
    )

    fields = """
        a.id,
        a.title,
        a.category,
        a.story_id,

        COALESCE(
            a.published_at,
            a.observed_at,
            a.collected_at
        ) AS t,

        ARRAY(
            SELECT DISTINCT country_code
            FROM newsmap_app.article_locations
            WHERE article_id = a.id
        ) AS countries,

        ARRAY(
            SELECT DISTINCT admin1_code
            FROM newsmap_app.article_locations
            WHERE article_id = a.id
              AND admin1_code IS NOT NULL
        ) AS regions
    """

    article = db.execute(
        f"""
        SELECT {fields}
        FROM newsmap_app.news_articles a
        WHERE a.id = %s
          AND a.source_language = 'kor'
        """,
        (article_id,)
    ).fetchone()

    if not article:
        return None

    if article["story_id"]:

        refresh_story(db, article["story_id"])

        return article["story_id"]

    candidates = db.execute(f"""

        SELECT {fields}

        FROM newsmap_app.stories s

        JOIN LATERAL (

            SELECT *
            FROM newsmap_app.news_articles

            WHERE story_id = s.id
              AND source_language = 'kor'

            ORDER BY {ARTICLE_DATE}, id

            LIMIT 1

        ) a ON TRUE

        WHERE s.last_reported_at >= %s
          AND s.first_reported_at <= %s

          AND ABS(EXTRACT(
              EPOCH FROM (
                  COALESCE(
                      a.published_at,
                      a.observed_at,
                      a.collected_at
                  ) - %s
              )
          )) <= 172800

        ORDER BY ABS(EXTRACT(
            EPOCH FROM (s.last_reported_at - %s)
        )), s.id

        LIMIT 300

    """, (
        article["t"] - timedelta(days=2),
        article["t"] + timedelta(days=2),
        article["t"],
        article["t"]
    )).fetchall()

    story_id = choose_story(article, candidates)

    if story_id is None:

        story_id = uuid4()

        db.execute("""
            INSERT INTO newsmap_app.stories (
                id, title, category,
                first_reported_at, last_reported_at
            )
            VALUES (%s, %s, %s, %s, %s)
        """, (
            story_id,
            article["title"],
            article["category"],
            article["t"],
            article["t"]
        ))

    db.execute("""
        UPDATE newsmap_app.news_articles
        SET story_id = %s
        WHERE id = %s
    """, (story_id, article_id))

    refresh_story(db, story_id)

    return story_id