"""주소(URL)와 함수를 잇는 곳. 요청값을 확인하고 repository에서 받은 값을 돌려준다."""
import datetime as dt
from dataclasses import dataclass
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, Path, Query, Request
from pydantic import StringConstraints

from . import repository
from .errors import ApiError
from .pagination import Position, decode_cursor, encode_cursor
from .rate_limit import check_report_limit
from .repository import Period
from .schemas import (
    ApiResponse,
    Category,
    CountryLinksData,
    DateCount,
    DatesData,
    MapData,
    MapLevel,
    PageInfo,
    PlaceSearchData,
    PlaceStoriesData,
    ReportData,
    ReportRequest,
    SearchData,
    StoryCountriesData,
    StoryDetailData,
    UnplacedData,
)

KST = dt.timezone(dt.timedelta(hours=9))
SELECTABLE_DAYS = 7  # 수집기(gdelt_scheduler.py)의 HISTORY_DAYS와 같다

router = APIRouter(prefix="/api")


def resolve_day(day: dt.date | None, now: dt.datetime) -> tuple[dt.date, Period]:
    """고른 날짜를 확인하고, 한국 시간 0시부터 다음 날 0시까지를 UTC로 바꾼다."""
    today = now.astimezone(KST).date()
    day = day or today
    if not today - dt.timedelta(days=SELECTABLE_DAYS - 1) <= day <= today:
        raise ApiError(
            400, "INVALID_DATE_RANGE", f"조회 가능한 날짜는 오늘을 포함한 최근 {SELECTABLE_DAYS}일입니다."
        )
    start = dt.datetime.combine(day, dt.time.min, KST).astimezone(dt.UTC)
    return day, Period(start, start + dt.timedelta(days=1))


# 여러 API가 함께 받는 요청값. Depends에 넣으면 FastAPI가 먼저 실행해 결과를 넘겨준다.


@dataclass
class SelectedDay:
    date: dt.date
    period: Period

    def as_response(self) -> dict:
        return {"date": self.date, "from_": self.period.start, "to": self.period.end}


def selected_day(date: dt.date | None = None) -> SelectedDay:
    """date를 생략하면 오늘(한국 시간)이다."""
    return SelectedDay(*resolve_day(date, dt.datetime.now(dt.UTC)))


@dataclass
class PageRequest:
    limit: int
    cursor: str | None

    def after(self, scope: list) -> Position | None:
        return decode_cursor(self.cursor, scope)

    def info(self, last: Position | None, has_more: bool, scope: list) -> PageInfo:
        next_cursor = encode_cursor(last, scope) if has_more and last else None
        return PageInfo(limit=self.limit, next_cursor=next_cursor, has_more=has_more)


def page_request(
    limit: Annotated[int, Query(ge=1, le=50)] = 20, cursor: str | None = None
) -> PageRequest:
    return PageRequest(limit, cursor)


Day = Annotated[SelectedDay, Depends(selected_day)]
Page = Annotated[PageRequest, Depends(page_request)]


@router.get("/map")
def get_map(
    day: Day, level: MapLevel = "country", category: Category | None = None
) -> ApiResponse[MapData]:
    """지역별 사건 수."""
    today = dt.datetime.now(KST).date()
    coverage = repository.get_coverage(day.period, today)
    return ApiResponse(
        data=MapData(
            **day.as_response(),
            level=level,
            last_updated_at=repository.get_last_updated_at(),
            coverage_status=coverage.get(day.date, "pending"),
            places=repository.get_map_places(level, day.period, category),
        )
    )


@router.get("/links")
def get_country_links(
    day: Day, category: Category | None = None
) -> ApiResponse[CountryLinksData]:
    """같은 사건에 함께 나온 나라의 짝. 지도에서 포물선으로 잇는다."""
    links = repository.get_country_links(day.period, category)
    return ApiResponse(data=CountryLinksData(**day.as_response(), items=links))


@router.get("/dates")
def get_dates() -> ApiResponse[DatesData]:
    """고를 수 있는 최근 7일과 날짜별 사건 수. 오래된 날짜부터 보낸다."""
    now = dt.datetime.now(dt.UTC)
    today, last_day = resolve_day(None, now)
    first = today - dt.timedelta(days=SELECTABLE_DAYS - 1)
    period = Period(resolve_day(first, now)[1].start, last_day.end)
    counts = repository.get_day_counts(period)
    coverage = repository.get_coverage(period, today)
    dates = []
    for i in range(SELECTABLE_DAYS):
        day = first + dt.timedelta(days=i)
        story_count, article_count = counts.get(day, (0, 0))
        dates.append(
            DateCount(
                date=day,
                story_count=story_count,
                article_count=article_count,
                coverage_status=coverage.get(day, "pending"),
            )
        )
    return ApiResponse(
        data=DatesData(
            available_from=first,
            available_to=today,
            timezone="Asia/Seoul",
            dates=dates,
        )
    )


@router.get("/places/{id}/stories")
def get_place_stories(
    id: str,
    day: Day,
    page: Page,
    map_level: MapLevel | None = None,
    category: Category | None = None,
) -> ApiResponse[PlaceStoriesData]:
    """지역의 사건 목록. 지도에서 원을 눌렀으면 그때의 단계를 map_level로 받는다."""
    place = repository.get_place(id)
    if place is None:
        raise ApiError(404, "NOT_FOUND", "장소를 찾을 수 없습니다.")
    scope = ["place", id, map_level, category, str(day.date)]
    total, items, has_more = repository.find_place_stories(
        id, map_level, day.period, category, page.limit, page.after(scope)
    )
    last = repository.story_position(items[-1]) if items else None
    return ApiResponse(
        data=PlaceStoriesData(
            **day.as_response(),
            place=place,
            map_level=map_level,
            total_count=total,
            items=items,
            page=page.info(last, has_more, scope),
        )
    )


# /stories/{id}보다 먼저 등록해야 한다. 아니면 "unplaced"를 사건 번호로 읽는다.
@router.get("/stories/unplaced")
def get_unplaced_stories(
    day: Day,
    page: Page,
    status: Literal["none", "hold"] | None = None,
    category: Category | None = None,
) -> ApiResponse[UnplacedData]:
    """장소가 없거나 보류된 사건 목록."""
    scope = ["unplaced", status, category, str(day.date)]
    total, items, has_more = repository.find_unplaced_stories(
        status, day.period, category, page.limit, page.after(scope)
    )
    last = repository.story_position(items[-1]) if items else None
    return ApiResponse(
        data=UnplacedData(
            **day.as_response(),
            status=status,
            total_count=total,
            items=items,
            page=page.info(last, has_more, scope),
        )
    )


@router.get("/stories/{id}")
def get_story(
    id: Annotated[str, Path(pattern="^[0-9]+$")], day: Day, page: Page
) -> ApiResponse[StoryDetailData]:
    """사건 상세와 고른 날짜의 기사."""
    scope = ["story", id, str(day.date)]
    found = repository.get_story(id, day.period, page.limit, page.after(scope))
    if found is None:
        raise ApiError(404, "NOT_FOUND", "사건을 찾을 수 없습니다.")
    story, articles, has_more = found
    last = repository.article_position(articles[-1]) if articles else None
    return ApiResponse(
        data=StoryDetailData(
            **day.as_response(),
            story=story,
            articles=articles,
            page=page.info(last, has_more, scope),
        )
    )


@router.get("/stories/{id}/countries")
def get_story_countries(
    id: Annotated[str, Path(pattern="^[0-9]+$")], day: Day
) -> ApiResponse[StoryCountriesData]:
    """사건의 기사에 나온 나라들. 지도에서 포물선으로 잇는다."""
    countries = repository.get_story_countries(id, day.period)
    if countries is None:
        raise ApiError(404, "NOT_FOUND", "사건을 찾을 수 없습니다.")
    return ApiResponse(data=StoryCountriesData(items=countries))


@router.get("/search")
def search(
    q: Annotated[str, StringConstraints(strip_whitespace=True, min_length=2, max_length=50), Query()],
    day: Day,
    page: Page,
    category: Category | None = None,
) -> ApiResponse[SearchData]:
    """고른 날짜의 기사 제목에서 찾는다."""
    scope = ["search", q, category, str(day.date)]
    total, items, has_more = repository.search_stories(
        q, day.period, category, page.limit, page.after(scope)
    )
    last = repository.story_position(items[-1].story) if items else None
    return ApiResponse(
        data=SearchData(
            **day.as_response(),
            q=q,
            total_count=total,
            items=items,
            page=page.info(last, has_more, scope),
        )
    )


@router.get("/places")
def search_places(
    q: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=50), Query()],
    limit: Annotated[int, Query(ge=1, le=50)] = 20,
) -> ApiResponse[PlaceSearchData]:
    """장소 이름 찾기. 위치 신고에서 맞는 장소를 고를 때 쓴다."""
    return ApiResponse(data=PlaceSearchData(q=q, items=repository.search_places(q, limit)))


@router.post("/reports", status_code=201)
def create_report(report: ReportRequest, request: Request) -> ApiResponse[ReportData]:
    """위치 오류 신고. 접수만 하고, 지도는 팀이 확인한 뒤에 바뀐다."""
    now = dt.datetime.now(dt.UTC)
    check_report_limit(request, now)
    if not repository.article_exists(report.article_id):
        raise ApiError(404, "NOT_FOUND", "기사를 찾을 수 없습니다.")
    if report.suggested_place_id and repository.get_place(report.suggested_place_id) is None:
        raise ApiError(404, "NOT_FOUND", "제안한 장소를 찾을 수 없습니다.")
    return ApiResponse(data=repository.add_report(report, now))
