"""API가 주고받는 데이터의 모양. 팀 API 명세서 v1.1과 이름을 똑같이 맞춘다."""
import datetime as dt
from typing import Generic, Literal, TypeVar

from pydantic import BaseModel

MapLevel = Literal["country", "sido", "sigungu"]
PlaceLevel = Literal["country", "sido", "sigungu", "city"]
# 그 날짜의 뉴스를 얼마나 모았는지: 모두 / 일부 / 아직
CoverageStatus = Literal["complete", "partial", "pending"]


T = TypeVar("T")


class ApiResponse(BaseModel, Generic[T]):
    """성공 응답을 감싸는 공통 모양. 실패 응답은 errors.py가 만든다."""

    success: bool = True
    data: T
    error: None = None


class Place(BaseModel):
    id: str
    name: str
    full_name: str  # v1.1에 추가를 제안한 값. "중구"만으로는 어느 도시인지 알 수 없다.
    place_level: PlaceLevel
    lat: float
    lng: float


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


class MapPlace(Place):
    is_fallback: bool  # 요청한 단계보다 넓은 장소까지만 알려진 사건을 모은 원
    story_count: int
    article_count: int
    top_story: TopStory


class MapData(BaseModel):
    level: MapLevel
    date: dt.date
    # from은 파이썬 예약어라 변수 이름으로 쓸 수 없어서, JSON으로 나갈 때만 from이 된다.
    from_: dt.datetime
    to: dt.datetime
    last_updated_at: dt.datetime | None
    coverage_status: CoverageStatus
    places: list[MapPlace]

    model_config = {
        "alias_generator": lambda name: name.rstrip("_"),
        "populate_by_name": True,
    }
