from datetime import date, datetime, time, timedelta, timezone
from typing import Annotated, Literal
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query

from db import get_db
from news_locations import BY_ID, LOCATIONS, public_locations
from schemas import NewsArticle, NewsPage


router = APIRouter(
    prefix="/api/news",
    tags=["News"]
)

KST = timezone(timedelta(hours=9))

ARTICLE_DATE = """
    COALESCE(a.published_at, a.observed_at, a.collected_at)
"""

ARTICLE_SELECT = """
    SELECT a.*, COALESCE((
        SELECT jsonb_agg(
            to_jsonb(l) - 'article_id'
            ORDER BY l.location_id
        )
        FROM newsmap_app.article_locations l
        WHERE l.article_id = a.id
    ), '[]'::jsonb) AS locations
    FROM newsmap_app.news_articles a
"""


def date_filter(selected_date):

    today = datetime.now(KST).date()
    earliest = today - timedelta(days=29)

    if (
        selected_date is not None
        and not earliest <= selected_date <= today
    ):
        raise HTTPException(
            422,
            "최근 30일 이내의 날짜를 선택하세요."
        )

    start = selected_date or earliest
    end = (selected_date or today) + timedelta(days=1)

    return (
        datetime.combine(start, time.min, KST),
        datetime.combine(end, time.min, KST)
    )


def region_column(code):

    loc = BY_ID.get(code)

    if (
        not loc
        or loc.country_code != "KR"
        or loc.kind not in ("admin1", "admin2")
    ):
        raise HTTPException(
            422,
            "유효하지 않은 국내 지역 코드입니다."
        )

    if loc.kind == "admin1":
        return "l.admin1_code"

    return "l.location_id"


def region_data(loc):

    return {
        "region_code": loc.id,
        "region_name": loc.name,
        "country_code": loc.country_code,
        "admin1_code": loc.admin1_code,
        "admin2_code": loc.admin2_code,
        "parent_id": loc.parent_id,
        "latitude": loc.latitude,
        "longitude": loc.longitude
    }


@router.get("/locations")
def locations():

    return public_locations()


@router.get("/regions")
def korea_regions():

    return [
        region_data(loc)
        for loc in LOCATIONS
        if loc.kind == "admin1"
    ]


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
        str | None,
        Query(pattern="^KR-(?:[0-9]{2}|[0-9]{5})$")
    ] = None,

    category: Annotated[
        str | None, Query(max_length=100)
    ] = None,

    place_status: Literal[
        "resolved", "unresolved"
    ] | None = None,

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

    db=Depends(get_db)
):

    start, end = date_filter(selected_date)

    clauses = [
        f"{ARTICLE_DATE} >= %s",
        f"{ARTICLE_DATE} < %s"
    ]

    params = [start, end]

    loc_clauses = []
    loc_params = []

    if category is not None:
        clauses.append("a.category = %s")
        params.append(category)

    if place_status is not None:
        clauses.append("a.place_status = %s")
        params.append(place_status)

    if country_code is not None:
        loc_clauses.append("l.country_code = %s")
        loc_params.append(country_code)

    if location_id is not None:

        loc = BY_ID.get(location_id)

        if loc and loc.kind == "country":
            column = "l.country_code"
            value = loc.country_code

        elif loc and loc.kind == "admin1":
            column = "l.admin1_code"
            value = loc.id

        else:
            column = "l.location_id"
            value = location_id

        loc_clauses.append(f"{column} = %s")
        loc_params.append(value)

    if region_code is not None:

        if country_code not in (None, "KR"):
            raise HTTPException(422, "국내 지역 코드입니다.")

        loc_clauses.extend([
            "l.country_code = 'KR'",
            f"{region_column(region_code)} = %s"
        ])

        loc_params.append(region_code)

    bounds = (west, south, east, north)

    if any(value is not None for value in bounds):

        if (
            any(value is None for value in bounds)
            or south > north
        ):
            raise HTTPException(
                422,
                "유효한 지도 범위를 지정하세요."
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


@router.get("/summary")
def summary(

    selected_date: Annotated[
        date | None, Query(alias="date")
    ] = None,

    country_code: Annotated[
        str | None, Query(pattern="^[A-Z]{2}$")
    ] = None,

    group_by: Literal[
        "country", "admin1", "admin2"
    ] = "country",

    region_code: Annotated[
        str | None,
        Query(pattern="^KR-(?:[0-9]{2}|[0-9]{5})$")
    ] = None,

    category: Annotated[
        str | None, Query(max_length=100)
    ] = None,

    include_zero: bool | None = None,

    db=Depends(get_db)
):

    start, end = date_filter(selected_date)

    where = [
        f"{ARTICLE_DATE} >= %s",
        f"{ARTICLE_DATE} < %s"
    ]

    params = [start, end]

    if category is not None:
        where.append("a.category = %s")
        params.append(category)

    if country_code is not None:
        where.append("l.country_code = %s")
        params.append(country_code)

    if group_by != "country":

        if country_code not in (None, "KR"):
            raise HTTPException(
                422,
                "국내 지역 집계는 대한민국만 지원합니다."
            )

        where.append("l.country_code = 'KR'")

    if region_code is not None:

        if country_code not in (None, "KR"):
            raise HTTPException(422, "국내 지역 코드입니다.")

        where.extend([
            "l.country_code = 'KR'",
            f"{region_column(region_code)} = %s"
        ])

        params.append(region_code)

    if group_by == "country":

        column = "l.country_code"
        key = "country_code"

    elif group_by == "admin1":

        column = "l.admin1_code"
        key = "region_code"

        where.append(
            "l.admin1_code IS NOT NULL"
        )

    else:

        column = "l.location_id"
        key = "region_code"

        where.append(
            "l.location_kind = 'admin2'"
        )

    rows = db.execute(
        f"""
        SELECT
            {column} AS {key},
            COUNT(DISTINCT a.id) AS article_count
        FROM newsmap_app.article_locations l
        JOIN newsmap_app.news_articles a
            ON a.id = l.article_id
        WHERE
        """
        + " AND ".join(where)
        + f"""
        GROUP BY {column}
        ORDER BY article_count DESC, {column}
        """,
        params
    ).fetchall()

    if group_by == "country":
        return rows

    counts = {
        row["region_code"]: row["article_count"]
        for row in rows
    }

    show_zero = (
        group_by == "admin1"
        if include_zero is None
        else include_zero
    )

    result = []

    for loc in LOCATIONS:

        if (
            loc.kind != group_by
            or loc.country_code != "KR"
        ):
            continue

        if region_code:

            if group_by == "admin1":

                if loc.id != BY_ID[region_code].admin1_code:
                    continue

            elif region_code not in (
                loc.admin1_code,
                loc.admin2_code
            ):
                continue

        count = counts.get(loc.id, 0)

        # 기사 1건 이상이면 모두 표시
        if count > 0 or show_zero:

            result.append({
                **region_data(loc),
                "article_count": count
            })

    return result


@router.get("/{article_id}", response_model=NewsArticle)
def detail(article_id: UUID, db=Depends(get_db)):

    row = db.execute(
        ARTICLE_SELECT + " WHERE a.id = %s",
        (article_id,)
    ).fetchone()

    if row is None:
        raise HTTPException(
            404,
            "기사를 찾을 수 없습니다."
        )

    return row