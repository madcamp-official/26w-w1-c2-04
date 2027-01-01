"""데이터를 꺼내 오는 곳.

지금은 가짜 데이터를 읽는다. DB가 준비되면 이 파일의 함수 안쪽만 SQL 조회로 바꾼다.
함수의 입력과 출력이 그대로면 routes.py와 화면은 고치지 않아도 된다.
"""
from collections import defaultdict
from datetime import datetime, timedelta

from .fake_data import PLACES, STORIES
from .schemas import MapLevel, MapPlace, TopStory

# 숫자가 클수록 좁은 장소다.
LEVEL_DEPTH = {"country": 0, "sido": 1, "sigungu": 2}


def _is_domestic(place_id: str) -> bool:
    return place_id == "KR" or place_id.startswith("KR-")


def _place_on_map(place_id: str, level: MapLevel) -> str:
    """사건의 장소를, 지도 단계에 맞는 원의 장소로 바꾼다."""
    item = PLACES[place_id]
    if _is_domestic(place_id):
        # 요청한 단계보다 좁으면 넓은 장소로 올라간다. (시도 단계: 해운대구 -> 부산)
        while LEVEL_DEPTH[item.place.place_level] > LEVEL_DEPTH[level]:
            item = PLACES[item.parent_id]
    elif item.place.place_level == "city" and level != "sigungu":
        # 해외 도시는 가장 자세한 단계에서만 따로 보여 준다.
        item = PLACES[item.parent_id]
    return item.place.id


def get_last_updated_at(now: datetime) -> datetime | None:
    """마지막 수집 시각. 15분마다 수집한다고 가정한다."""
    return now.replace(minute=now.minute // 15 * 15, second=0, microsecond=0)


def get_map_places(
    level: MapLevel, start: datetime, end: datetime, now: datetime
) -> list[MapPlace]:
    """start 이상 end 미만에 수집된 기사를 장소별로 모아 센다."""
    groups = defaultdict(list)
    for story in STORIES:
        if story.place_id is None:
            continue
        seen = [now - timedelta(minutes=m) for m in story.minutes_ago]
        seen = [t for t in seen if start <= t < end]
        if seen:
            groups[_place_on_map(story.place_id, level)].append((story, seen))

    result = []
    for place_id, stories in groups.items():
        place = PLACES[place_id].place
        # 기사가 가장 많은 사건. 같으면 더 최근 사건.
        top, _ = max(stories, key=lambda s: (len(s[1]), max(s[1])))
        result.append(
            MapPlace(
                **place.model_dump(),
                is_broad=_is_domestic(place_id)
                and LEVEL_DEPTH[place.place_level] < LEVEL_DEPTH[level],
                story_count=len(stories),
                article_count=sum(len(seen) for _, seen in stories),
                top_story=TopStory(id=top.id, title=top.title),
            )
        )
    return sorted(result, key=lambda p: (-p.story_count, p.id))
