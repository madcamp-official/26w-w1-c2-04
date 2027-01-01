"""DB에서 사건과 기사를 읽는 SQL. 표는 backend/schema.sql에 있다."""
from dataclasses import dataclass
from datetime import date, datetime
from uuid import UUID

from db import connect

from .schemas import Category, PlaceStatus


@dataclass(frozen=True)
class ArticleRow:
    id: UUID
    title: str
    outlet_name: str
    url: str
    seen_at: datetime
    published_at: datetime | None
    status: PlaceStatus
    place_id: str | None


@dataclass(frozen=True)
class StoryRow:
    id: int  # DB의 UUID를 정수로 바꾼 값. 명세서의 사건 번호가 숫자이기 때문이다
    title: str
    status: PlaceStatus
    place_id: str | None
    articles: list[ArticleRow]  # 고른 기간의 기사. 최신순


# 수집 시각. GDELT 기사는 파일의 시각(observed_at), RSS 기사는 저장한 시각(collected_at)이다.
SEEN_AT = "date_trunc('second', LEAST(a.observed_at, a.collected_at))"

# 대표 장소가 있으면 located, 후보만 있고 정하지 못했으면 hold, 후보도 없으면 none
STORY_COLUMNS = """
    s.id AS story_id, s.title AS story_title, s.primary_location_id AS story_place_id,
    CASE
        WHEN s.primary_location_id IS NOT NULL THEN 'located'
        WHEN EXISTS (
            SELECT 1 FROM newsmap_app.news_articles c
            WHERE c.story_id = s.id AND c.place_status = 'resolved'
        ) THEN 'hold'
        ELSE 'none'
    END AS story_status
"""

ARTICLE_COLUMNS = f"""
    a.id, a.title, a.publisher AS outlet_name, a.url, {SEEN_AT} AS seen_at, a.published_at,
    a.primary_location_id AS place_id,
    CASE
        WHEN a.primary_location_id IS NOT NULL THEN 'located'
        WHEN a.place_status = 'resolved' THEN 'hold'
        ELSE 'none'
    END AS status
"""


def _fetch(sql: str, values: tuple = ()) -> list[dict]:
    with connect() as db:
        return db.execute(sql, values).fetchall()


def _story(row: dict) -> StoryRow:
    return StoryRow(
        row.pop("story_id").int,
        row.pop("story_title"),
        row.pop("story_status"),
        row.pop("story_place_id"),
        [],
    )


def load_stories(start: datetime, end: datetime, category: Category | None) -> list[StoryRow]:
    """start 이상 end 미만에 수집된 기사를 사건별로 묶는다. category가 없으면 모든 분류."""
    rows = _fetch(
        f"""
        SELECT {STORY_COLUMNS}, {ARTICLE_COLUMNS}
        FROM newsmap_app.news_articles a
        JOIN newsmap_app.stories s ON s.id = a.story_id
        WHERE {SEEN_AT} >= %s AND {SEEN_AT} < %s AND (%s::text IS NULL OR s.category = %s)
        ORDER BY seen_at DESC, a.id DESC
        """,
        (start, end, category, category),
    )
    stories = {}
    for row in rows:
        story = _story(row)  # 사건의 열을 빼면 기사의 열만 남는다
        stories.setdefault(story.id, story).articles.append(ArticleRow(**row))
    return list(stories.values())


def load_story(story_id: str, start: datetime, end: datetime) -> StoryRow | None:
    """사건 하나. 그 기간에 기사가 없어도 사건은 돌려준다."""
    if len(story_id) > 39 or int(story_id) >= 2**128:  # UUID가 될 수 없는 큰 수
        return None
    key = UUID(int=int(story_id))
    found = _fetch(f"SELECT {STORY_COLUMNS} FROM newsmap_app.stories s WHERE s.id = %s", (key,))
    if not found:
        return None
    story = _story(found[0])
    rows = _fetch(
        f"""
        SELECT {ARTICLE_COLUMNS}
        FROM newsmap_app.news_articles a
        WHERE a.story_id = %s AND {SEEN_AT} >= %s AND {SEEN_AT} < %s
        ORDER BY seen_at DESC, a.id DESC
        """,
        (key, start, end),
    )
    story.articles.extend(ArticleRow(**row) for row in rows)
    return story


def load_story_countries(story_id: int, start: datetime, end: datetime) -> list[str]:
    """그 기간의 기사에 나온 나라의 두 글자 코드. 여러 기사에 나온 나라부터."""
    rows = _fetch(
        f"""
        SELECT l.country_code
        FROM newsmap_app.news_articles a
        JOIN newsmap_app.article_locations l ON l.article_id = a.id
        WHERE a.story_id = %s AND {SEEN_AT} >= %s AND {SEEN_AT} < %s
        GROUP BY l.country_code
        ORDER BY COUNT(DISTINCT a.id) DESC, l.country_code
        """,
        (UUID(int=story_id), start, end),
    )
    return [row["country_code"] for row in rows]


def load_country_pairs(
    start: datetime, end: datetime, category: Category | None, limit: int
) -> list[tuple[str, str, int]]:
    """같은 사건에 함께 나온 두 나라와 그런 사건의 수. 많은 짝부터."""
    rows = _fetch(
        f"""
        WITH mentioned AS (
            SELECT DISTINCT a.story_id, l.country_code
            FROM newsmap_app.news_articles a
            JOIN newsmap_app.stories s ON s.id = a.story_id
            JOIN newsmap_app.article_locations l ON l.article_id = a.id
            WHERE {SEEN_AT} >= %s AND {SEEN_AT} < %s AND (%s::text IS NULL OR s.category = %s)
        )
        SELECT x.country_code AS one, y.country_code AS other, COUNT(*) AS stories
        FROM mentioned x
        JOIN mentioned y ON y.story_id = x.story_id AND x.country_code < y.country_code
        GROUP BY one, other
        ORDER BY stories DESC, one, other
        LIMIT %s
        """,
        (start, end, category, category, limit),
    )
    return [(row["one"], row["other"], row["stories"]) for row in rows]


def count_by_day(start: datetime, end: datetime) -> dict[date, tuple[int, int]]:
    """한국 날짜별 (사건 수, 기사 수)."""
    rows = _fetch(
        f"""
        SELECT ({SEEN_AT} AT TIME ZONE 'Asia/Seoul')::date AS day,
               COUNT(DISTINCT a.story_id) AS stories, COUNT(*) AS articles
        FROM newsmap_app.news_articles a
        WHERE a.story_id IS NOT NULL AND {SEEN_AT} >= %s AND {SEEN_AT} < %s
        GROUP BY day
        """,
        (start, end),
    )
    return {row["day"]: (row["stories"], row["articles"]) for row in rows}


def count_files_by_day(start: datetime, end: datetime) -> dict[date, int]:
    """한국 날짜별로 처리를 끝낸 GDELT 파일 수."""
    rows = _fetch(
        """
        SELECT (archive_at AT TIME ZONE 'Asia/Seoul')::date AS day, COUNT(*) AS files
        FROM newsmap_app.gdelt_batches
        WHERE status = 'completed' AND archive_at >= %s AND archive_at < %s
        GROUP BY day
        """,
        (start, end),
    )
    return {row["day"]: row["files"] for row in rows}


def last_updated_at() -> datetime | None:
    """RSS나 GDELT 수집이 마지막으로 성공한 시각."""
    rows = _fetch(
        """
        SELECT GREATEST(
            (SELECT MAX(succeeded_at) FROM newsmap_app.news_crawl_state),
            (SELECT MAX(finished_at) FROM newsmap_app.gdelt_batches WHERE status = 'completed')
        ) AS at
        """
    )
    return rows[0]["at"]


def article_exists(article_id: UUID) -> bool:
    return bool(_fetch("SELECT 1 FROM newsmap_app.news_articles WHERE id = %s", (article_id,)))
