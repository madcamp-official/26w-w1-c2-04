"""API가 주고받는 데이터의 모양. 팀 API 명세서 v1.1과 이름을 똑같이 맞춘다."""
import datetime as dt
from typing import Annotated, Generic, Literal, TypeVar
from uuid import UUID

from pydantic import BaseModel, StringConstraints

MapLevel = Literal["country", "sido", "sigungu"]
PlaceStatus = Literal["located", "none", "hold"]  # 장소 확정 / 장소 없음 / 보류
PlaceLevel = Literal["country", "sido", "sigungu", "city"]
# 그 날짜의 뉴스를 얼마나 모았는지: 모두 / 일부 / 아직
CoverageStatus = Literal["complete", "partial", "pending"]
# 정치, 경제, 사회, 문화, 과학·기술, 스포츠, 기타. 기사를 나누는 일은 news_categories.py가 한다
Category = Literal["politics", "economy", "society", "culture", "science_tech", "sports", "other"]

T = TypeVar("T")


class ApiResponse(BaseModel, Generic[T]):
    """성공 응답을 감싸는 공통 모양. 실패 응답은 errors.py가 만든다."""

    success: bool = True
    data: T
    error: None = None


class DateCount(BaseModel):
    date: dt.date
    story_count: int
    article_count: int
    coverage_status: CoverageStatus


class DatesData(BaseModel):
    available_from: dt.date
    available_to: dt.date
    timezone: str
    dates: list[DateCount]


class TopStory(BaseModel):
    id: str
    title: str


class MapPlace(BaseModel):
    id: str
    name: str
    lat: float
    lng: float
    place_level: PlaceLevel
    is_fallback: bool  # 요청한 단계보다 넓은 장소까지만 알려진 사건을 모은 원
    story_count: int
    article_count: int
    top_story: TopStory


class DayData(BaseModel):
    """고른 날짜와 그 구간. 날짜로 조회하는 응답이 함께 쓴다."""

    date: dt.date
    # from은 파이썬 예약어라 변수 이름으로 쓸 수 없어서, JSON으로 나갈 때만 from이 된다.
    from_: dt.datetime
    to: dt.datetime

    model_config = {
        "alias_generator": lambda name: name.rstrip("_"),
        "populate_by_name": True,
    }


class MapData(DayData):
    level: MapLevel
    last_updated_at: dt.datetime | None
    coverage_status: CoverageStatus
    places: list[MapPlace]


class Place(BaseModel):
    id: str
    name: str
    level: PlaceLevel
    country_code: str
    lat: float
    lng: float


class StorySummary(BaseModel):
    """사건 요약. 개수와 시각은 고른 날짜 안의 값이다."""

    id: str
    title: str
    place_status: PlaceStatus
    place: Place | None
    article_count: int
    outlet_count: int
    first_seen_at: dt.datetime | None
    last_seen_at: dt.datetime | None


class Article(BaseModel):
    id: UUID
    title: str
    outlet_name: str
    url: str
    seen_at: dt.datetime
    published_at: dt.datetime | None
    place_status: PlaceStatus
    place: Place | None


class PageInfo(BaseModel):
    limit: int
    next_cursor: str | None
    has_more: bool


class PlaceStoriesData(DayData):
    place: Place
    map_level: MapLevel | None
    total_count: int
    items: list[StorySummary]
    page: PageInfo


class StoryCountriesData(BaseModel):
    items: list[Place]


class CountryLink(BaseModel):
    """같은 사건에 함께 나온 두 나라"""

    places: tuple[Place, Place]
    story_count: int


class CountryLinksData(DayData):
    items: list[CountryLink]


class UnplacedData(DayData):
    status: Literal["none", "hold"] | None
    total_count: int
    items: list[StorySummary]
    page: PageInfo


class StoryDetailData(DayData):
    story: StorySummary
    articles: list[Article]
    page: PageInfo


class SearchItem(BaseModel):
    story: StorySummary
    matched_article_id: UUID
    matched_title: str


class SearchData(DayData):
    q: str
    total_count: int
    items: list[SearchItem]
    page: PageInfo


class PlaceMatch(BaseModel):
    place: Place
    display_name: str  # 상위 지역을 붙인 이름. "중구"가 어느 도시인지 구분한다.
    matched_alias: str | None  # 별칭으로 찾았으면 그 별칭


class PlaceSearchData(BaseModel):
    q: str
    items: list[PlaceMatch]


class ReportRequest(BaseModel):
    article_id: UUID
    # 지역이 틀림 / 장소가 없는 기사 / 여러 곳이라 애매함 / 기타
    reason_type: Literal["wrong_region", "no_location", "ambiguous", "other"]
    reason: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=500)]
    suggested_place_id: str | None = None


class ReportData(BaseModel):
    id: str
    status: Literal["open"]
    created_at: dt.datetime
