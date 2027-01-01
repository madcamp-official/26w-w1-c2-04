from datetime import date, datetime, time, timedelta, timezone
from typing import Annotated, Literal
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query

from db import get_db
from news_locations import public_locations
from korea_regions import KOREA_REGIONS
from schemas import NewsArticle, NewsPage


router = APIRouter(
    prefix="/api/news",
    tags=["News"]
)

KST = timezone(timedelta(hours=9))

REGION_CODES = {
    region[0] for region in KOREA_REGIONS
}

ARTICLE_DATE = """
    COALESCE(
        a.published_at,
        a.observed_at,
        a.collected_at
    )
"""

ARTICLE_SELECT = """
    SELECT a.*,
        COALESCE((
            SELECT jsonb_agg(
                to_jsonb(l) - 'article_id'
                ORDER BY l.location_id
            )
            FROM newsmap_app.article_locations l
            WHERE l.article_id = a.id
        ), '[]'::jsonb) AS locations
    FROM newsmap_app.news_articles a
"""


def date_filter(selected_date: date | None):

    today = datetime.now(KST).date()
    earliest = today - timedelta(days=29)

    if selected_date is None:

        start_day = earliest
        end_day = today + timedelta(days=1)

    else:

        if not earliest <= selected_date <= today:
            raise HTTPException(
                422,
                "최근 30일 이내의 날짜를 선택하세요."
            )

        start_day = selected_date
        end_day = selected_date + timedelta(days=1)

    return (
        datetime.combine(start_day, time.min, KST),
        datetime.combine(end_day, time.min, KST)
    )


# 전체 지원 지역 목록
@router.get("/locations")
def locations():

    return public_locations()


# 대한민국 17개 시·도 목록
@router.get("/regions")
def korea_regions():

    return [
        {
            "region_code": code,
            "region_name": name,
            "country_code": "KR",
            "latitude": lat,
            "longitude": lon
        }

        for code, name, lat, lon, aliases
        in KOREA_REGIONS
    ]


# 뉴스 목록 조회
@router.get("", response_model=NewsPage)
def list_news(

    selected_date: Annotated[
        date | None, Query(alias="date")
    ] = None,

    country_code: Annotated[
        str | None, Query(pattern="^[A-Z]{2}$")
    ] = None,

    location_id: Annotated[
        str | None, Query(max_length=60)
    ] = None,

    region_code: Annotated[
        str | None, Query(pattern="^KR-[0-9]{2}$")
    ] = None,

    category: Annotated[
        str | None, Query(max_length=100)
    ] = None,

    west: Annotated[
        float | None, Query(ge=-180, le=180)
    ] = None,

    south: Annotated[
        float | None, Query(ge=-90, le=90)
    ] = None,

    east: Annotated[
        float | None, Query(ge=-180, le=180)
    ] = None,

    north: Annotated[
        float | None, Query(ge=-90, le=90)
    ] = None,

    limit: Annotated[
        int, Query(ge=1, le=200)
    ] = 100,

    offset: Annotated[
        int, Query(ge=0, le=100000)
    ] = 0,

    db=Depends(get_db),
):

    start, end = date_filter(selected_date)

    clauses = [
        f"{ARTICLE_DATE} >= %s",
        f"{ARTICLE_DATE} < %s"
    ]

    params = [start, end]

    loc_clauses = []
    loc_params = []

    if country_code is not None:
        loc_clauses.append("l.country_code = %s")
        loc_params.append(country_code)

    if location_id is not None:
        loc_clauses.append("l.location_id = %s")
        loc_params.append(location_id)

    if region_code is not None:

        if region_code not in REGION_CODES:
            raise HTTPException(
                422, "유효하지 않은 국내 지역 코드입니다."
            )

        if country_code not in (None, "KR"):
            raise HTTPException(
                422, "국내 지역 코드는 대한민국에만 사용 가능합니다."
            )

        loc_clauses.append("l.country_code = 'KR'")
        loc_clauses.append("l.admin1_code = %s")

        loc_params.append(region_code)

    if category is not None:
        clauses.append("a.category = %s")
        params.append(category)

    # 지도 화면 범위 필터
    bounds = (west, south, east, north)

    if any(value is not None for value in bounds):

        if (
            any(value is None for value in bounds)
            or south > north
        ):
            raise HTTPException(
                422, "유효한 지도 범위를 지정하세요."
            )

        loc_clauses.append(
            "l.latitude BETWEEN %s AND %s"
        )

        loc_params.extend((south, north))

        if west <= east:

            loc_clauses.append(
                "l.longitude BETWEEN %s AND %s"
            )

        else:

            loc_clauses.append(
                "(l.longitude >= %s OR l.longitude <= %s)"
            )

        loc_params.extend((west, east))

    if loc_clauses:

        clauses.append(
            "EXISTS ("
            "SELECT 1 FROM newsmap_app.article_locations l "
            "WHERE l.article_id = a.id AND "
            + " AND ".join(loc_clauses)
            + ")"
        )

        params.extend(loc_params)

    rows = db.execute(
        ARTICLE_SELECT
        + " WHERE "
        + " AND ".join(clauses)
        + f" ORDER BY {ARTICLE_DATE} DESC, a.id"
        + " LIMIT %s OFFSET %s",
        (*params, limit + 1, offset)
    ).fetchall()

    return {
        "items": rows[:limit],
        "limit": limit,
        "offset": offset,
        "has_more": len(rows) > limit
    }


# 국가별 또는 국내 시·도별 기사 수 집계
@router.get("/summary")
def summary(

    selected_date: Annotated[
        date | None, Query(alias="date")
    ] = None,

    country_code: Annotated[
        str | None, Query(pattern="^[A-Z]{2}$")
    ] = None,

    group_by: Literal[
        "country", "admin1"
    ] = "country",

    category: Annotated[
        str | None, Query(max_length=100)
    ] = None,

    db=Depends(get_db),
):

    start, end = date_filter(selected_date)

    where = (
        f"{ARTICLE_DATE} >= %s "
        f"AND {ARTICLE_DATE} < %s"
    )

    params = [start, end]

    if category is not None:
        where += " AND a.category = %s"
        params.append(category)

    # 국내 시·도별 집계
    if group_by == "admin1":

        if country_code not in (None, "KR"):
            raise HTTPException(
                422, "국내 지역 집계는 대한민국만 지원합니다."
            )

        rows = db.execute("""
            SELECT
                l.admin1_code AS region_code,
                COUNT(DISTINCT a.id) AS article_count

            FROM newsmap_app.article_locations l

            JOIN newsmap_app.news_articles a
                ON a.id = l.article_id

            WHERE l.country_code = 'KR'
              AND l.admin1_code IS NOT NULL
              AND """ + where + """

            GROUP BY l.admin1_code
        """, params).fetchall()

        counts = {
            row["region_code"]: row["article_count"]
            for row in rows
        }

        # 기사가 없는 지역도 0으로 반환
        return [
            {
                "region_code": code,
                "region_name": name,
                "country_code": "KR",
                "latitude": lat,
                "longitude": lon,
                "article_count": counts.get(code, 0)
            }

            for code, name, lat, lon, aliases
            in KOREA_REGIONS
        ]

    # 국가별 집계
    if country_code is not None:
        where += " AND l.country_code = %s"
        params.append(country_code)

    return db.execute("""
        SELECT
            l.country_code,
            COUNT(DISTINCT a.id) AS article_count

        FROM newsmap_app.article_locations l

        JOIN newsmap_app.news_articles a
            ON a.id = l.article_id

        WHERE """ + where + """

        GROUP BY l.country_code

        ORDER BY
            article_count DESC,
            l.country_code

    """, params).fetchall()


# 뉴스 상세 조회
@router.get("/{article_id}", response_model=NewsArticle)
def detail(article_id: UUID, db=Depends(get_db)):

    row = db.execute(
        ARTICLE_SELECT + " WHERE a.id = %s",
        (article_id,)
    ).fetchone()

    if row is None:
        raise HTTPException(
            404, "기사를 찾을 수 없습니다."
        )

    return row