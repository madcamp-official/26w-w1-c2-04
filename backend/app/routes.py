"""주소(URL)와 함수를 잇는 곳. 요청값을 확인하고 repository에서 받은 값을 돌려준다."""
import datetime as dt

from fastapi import APIRouter

from . import repository
from .errors import ApiError
from .schemas import ApiResponse, DateCount, DatesData, MapData, MapLevel

KST = dt.timezone(dt.timedelta(hours=9))
SELECTABLE_DAYS = 30

router = APIRouter(prefix="/api")


def resolve_day(day: dt.date | None, now: dt.datetime) -> tuple[dt.date, dt.datetime, dt.datetime]:
    """고른 날짜를 확인하고, 한국 시간 0시부터 다음 날 0시까지를 UTC로 바꾼다."""
    today = now.astimezone(KST).date()
    day = day or today
    if not today - dt.timedelta(days=SELECTABLE_DAYS - 1) <= day <= today:
        raise ApiError(
            400, "INVALID_DATE_RANGE", "조회 가능한 날짜는 오늘을 포함한 최근 30일입니다."
        )
    start = dt.datetime.combine(day, dt.time.min, KST).astimezone(dt.UTC)
    return day, start, start + dt.timedelta(days=1)


@router.get("/map")
def get_map(level: MapLevel = "country", date: dt.date | None = None) -> ApiResponse[MapData]:
    """지역별 사건 수. date를 생략하면 오늘(한국 시간)이다."""
    now = dt.datetime.now(dt.UTC)
    day, start, end = resolve_day(date, now)
    return ApiResponse(
        data=MapData(
            level=level,
            date=day,
            from_=start,
            to=end,
            last_updated_at=repository.get_last_updated_at(now),
            coverage_status=repository.get_coverage_status(day, now.astimezone(KST).date()),
            places=repository.get_map_places(level, start, end, now),
        )
    )


@router.get("/dates")
def get_dates() -> ApiResponse[DatesData]:
    """고를 수 있는 최근 30일과 날짜별 사건 수. 오래된 날짜부터 보낸다."""
    now = dt.datetime.now(dt.UTC)
    today = now.astimezone(KST).date()
    dates = []
    for days_ago in reversed(range(SELECTABLE_DAYS)):
        day, start, end = resolve_day(today - dt.timedelta(days=days_ago), now)
        story_count, article_count = repository.get_day_counts(start, end, now)
        dates.append(
            DateCount(
                date=day,
                story_count=story_count,
                article_count=article_count,
                coverage_status=repository.get_coverage_status(day, today),
            )
        )
    return ApiResponse(
        data=DatesData(
            available_from=dates[0].date,
            available_to=today,
            timezone="Asia/Seoul",
            dates=dates,
        )
    )
