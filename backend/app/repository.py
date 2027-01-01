"""데이터를 꺼내 오는 곳.

지금은 가짜 데이터를 읽는다. DB가 준비되면 이 파일의 함수 안쪽만 SQL 조회로 바꾼다.
함수의 입력과 출력이 그대로면 routes.py와 화면은 고치지 않아도 된다.
"""
from collections import defaultdict
from datetime import date, datetime, timedelta

from .fake_data import STORIES
from .places import PLACES, is_fallback, place_on_map
from .schemas import CoverageStatus, MapLevel, MapPlace, TopStory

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
            groups[place_on_map(story.place_id, level)].append((story, seen))

    result = []
    for place_id, stories in groups.items():
        # 가장 최근에 기사가 나온 사건. 같으면 번호가 큰 사건.
        top, _ = max(stories, key=lambda s: (max(s[1]), s[0].id))
        place = PLACES[place_id]
        result.append(
            MapPlace(
                id=place.id,
                name=place.name,
                lat=place.lat,
                lng=place.lng,
                place_level=place.level,
                is_fallback=is_fallback(place_id, level),
                story_count=len(stories),
                article_count=sum(len(seen) for _, seen in stories),
                top_story=TopStory(id=str(top.id), title=top.title),
            )
        )
    return sorted(result, key=lambda p: (-p.story_count, p.id))
