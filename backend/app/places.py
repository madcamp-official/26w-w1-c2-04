"""장소 목록. places.json을 한 번 읽어 두고 번호로 찾는다.

장소 번호의 규칙(국내 KR-행정구역코드, 나라 ISO 두 글자, 해외 도시 임시 번호)은 places.json에만 있다.
번호를 바꾸려면 places.json과 지도 경계 파일(frontend/public)의 id, tests/fake_data.py의 place_id를 바꾼다.
수집기(news_locations.py)도 같은 파일을 읽는다.
"""
import json
from dataclasses import dataclass
from pathlib import Path

from .schemas import MapLevel, PlaceLevel


@dataclass(frozen=True)
class PlaceRecord:
    id: str
    name: str
    level: PlaceLevel
    country_code: str
    lat: float
    lng: float
    parent_id: str | None  # 한 단계 넓은 장소. 해운대구 -> 부산 -> 대한민국
    display_name: str  # 상위 지역을 붙인 이름
    aliases: list[str]


_rows = json.loads((Path(__file__).parents[1] / "places.json").read_text(encoding="utf-8"))
PLACES = {row["id"]: PlaceRecord(**row) for row in _rows}

# 숫자가 클수록 좁은 장소다. 해외 도시는 가장 자세한 단계에서만 따로 보여 준다.
LEVEL_DEPTH = {"country": 0, "sido": 1, "sigungu": 2, "city": 2}


def place_on_map(place_id: str, level: MapLevel) -> str:
    """사건의 장소를, 지도 단계에 맞는 원의 장소로 바꾼다."""
    place = PLACES[place_id]
    # 요청한 단계보다 좁으면 넓은 장소로 올라간다. (시도 단계: 해운대구 -> 부산, 도쿄 -> 일본)
    while LEVEL_DEPTH[place.level] > LEVEL_DEPTH[level]:
        place = PLACES[place.parent_id]
    return place.id


def is_fallback(place_id: str, level: MapLevel) -> bool:
    """요청한 단계보다 넓은 장소에 남은 원인지. 해외는 시도 단계가 없어 나라가 제자리다."""
    place = PLACES[place_id]
    if place.country_code != "KR" and level == "sido":
        return False
    return LEVEL_DEPTH[place.level] < LEVEL_DEPTH[level]
