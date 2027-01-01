"""API가 주고받는 데이터의 모양. API 명세서와 이름을 똑같이 맞춘다."""
from datetime import datetime
from typing import Literal

from pydantic import BaseModel

MapLevel = Literal["country", "sido", "sigungu"]
PlaceLevel = Literal["country", "sido", "sigungu", "city"]


class Place(BaseModel):
    id: str
    name: str
    full_name: str
    place_level: PlaceLevel
    lat: float
    lng: float


class TopStory(BaseModel):
    id: int
    title: str


class MapPlace(Place):
    is_broad: bool
    story_count: int
    article_count: int
    top_story: TopStory


class MapResponse(BaseModel):
    level: MapLevel
    # from은 파이썬 예약어라 변수 이름으로 쓸 수 없어서, JSON으로 나갈 때만 from이 된다.
    from_: datetime
    to: datetime
    last_updated_at: datetime | None
    places: list[MapPlace]

    model_config = {
        "alias_generator": lambda name: name.rstrip("_"),
        "populate_by_name": True,
    }
