"""데이터를 꺼내 오는 곳.

지금은 가짜 데이터를 읽는다. DB가 준비되면 이 파일의 함수 안쪽만 SQL 조회로 바꾼다.
함수의 입력과 출력이 그대로면 routes.py와 화면은 고치지 않아도 된다.
"""
from collections import defaultdict
from datetime import date, datetime, timedelta

from .fake_data import PLACES, STORIES
from .schemas import CoverageStatus, MapLevel, MapPlace, TopStory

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


def _is_fallback(place_id: str, level: MapLevel) -> bool:
    """요청한 단계보다 넓은 장소에 남은 원인지."""
    place_level = PLACES[place_id].place.place_level
    if _is_domestic(place_id):
        return LEVEL_DEPTH[place_level] < LEVEL_DEPTH[level]
    # 해외는 가장 자세한 단계에서만 도시로 나뉜다. 그때 나라에 남은 원만 해당한다.
    return level == "sigungu" and place_level == "country"


def get_last_updated_at(now: datetime) -> datetime | None:
    """마지막 수집 시각. 15분마다 수집한다고 가정한다."""
    return now.replace(minute=now.minute // 15 * 15, second=0, microsecond=0)


# 가짜 데이터는 오늘을 포함한 최근 7일에만 있다.
FAKE_DAYS = 7


def get_coverage_status(day: date, today: date) -> CoverageStatus:
    """그 날짜의 뉴스를 얼마나 모았는지. 오늘은 아직 끝나지 않아 항상 일부다."""
    if day == today:
        return "partial"
    return "complete" if (today - day).days < FAKE_DAYS else "pending"


def _fake_seen_times(story, start: datetime, end: datetime, now: datetime) -> list[datetime]:
    """가짜 기사의 수집 시각을 고른 날짜 안에 만든다. DB가 생기면 지운다."""
    days_ago = (now - start).days
    # 날짜를 바꾸면 지도가 달라지도록, 지난 날짜에서는 사건을 3개 중 1개씩 뺀다.
    if days_ago >= FAKE_DAYS or (days_ago > 0 and (story.id + days_ago) % 3 == 0):
        return []
    passed = min(end, now) - start
    return [start + passed * (1 - m / 1440) for m in story.minutes_ago]


def get_day_counts(start: datetime, end: datetime, now: datetime) -> tuple[int, int]:
    """하루의 사건 수와 기사 수. 지도에 없는 장소 미확정 사건도 센다."""
    counts = [len(_fake_seen_times(story, start, end, now)) for story in STORIES]
    return sum(1 for count in counts if count), sum(counts)


def get_map_places(
    level: MapLevel, start: datetime, end: datetime, now: datetime
) -> list[MapPlace]:
    """start 이상 end 미만에 수집된 기사를 장소별로 모아 센다."""
    groups = defaultdict(list)
    for story in STORIES:
        if story.place_id is None:
            continue
        seen = _fake_seen_times(story, start, end, now)
        if seen:
            groups[_place_on_map(story.place_id, level)].append((story, seen))

    result = []
    for place_id, stories in groups.items():
        # 가장 최근에 기사가 나온 사건. 같으면 번호가 큰 사건.
        top, _ = max(stories, key=lambda s: (max(s[1]), s[0].id))
        result.append(
            MapPlace(
                **PLACES[place_id].place.model_dump(),
                is_fallback=_is_fallback(place_id, level),
                story_count=len(stories),
                article_count=sum(len(seen) for _, seen in stories),
                top_story=TopStory(id=str(top.id), title=top.title),
            )
        )
    return sorted(result, key=lambda p: (-p.story_count, p.id))
