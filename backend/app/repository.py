"""데이터를 꺼내 오는 곳.

지금은 가짜 데이터를 읽는다. DB가 준비되면 이 파일의 함수 안쪽만 SQL 조회로 바꾼다.
함수의 입력과 출력이 그대로면 routes.py와 화면은 고치지 않아도 된다.

모든 조회는 start 이상 end 미만에 수집된 기사만 본다. 목록은 (이번에 보낼 것, 뒤에 더 있는지)를 돌려준다.
"""
from collections import defaultdict
from dataclasses import dataclass
from datetime import date, datetime, timedelta
from uuid import UUID

from .fake_data import FAKE_DAYS, STORIES, FakeArticle, FakeStory, fake_articles
from .pagination import Position
from .places import PLACES, is_fallback, place_on_map
from .schemas import (
    Article,
    CoverageStatus,
    MapLevel,
    MapPlace,
    Place,
    PlaceMatch,
    ReportData,
    ReportRequest,
    SearchItem,
    StorySummary,
    TopStory,
)


@dataclass(frozen=True)
class Period:
    start: datetime
    end: datetime
    now: datetime  # 가짜 데이터가 아직 오지 않은 시각의 기사를 만들지 않게 한다


def get_last_updated_at(now: datetime) -> datetime | None:
    """마지막 수집 시각. 15분마다 수집한다고 가정한다."""
    return now.replace(minute=now.minute // 15 * 15, second=0, microsecond=0)


def get_coverage_status(day: date, today: date) -> CoverageStatus:
    """그 날짜의 뉴스를 얼마나 모았는지. 오늘은 아직 끝나지 않아 항상 일부다."""
    if day == today:
        return "partial"
    return "complete" if (today - day).days < FAKE_DAYS else "pending"


def _articles_of(story: FakeStory, period: Period) -> list[FakeArticle]:
    return fake_articles(story, period.start, period.end, get_last_updated_at(period.now))


def get_day_counts(period: Period) -> tuple[int, int]:
    """하루의 사건 수와 기사 수. 지도에 없는 장소 미확정 사건도 센다."""
    counts = [len(_articles_of(story, period)) for story in STORIES]
    return sum(1 for count in counts if count), sum(counts)


def get_map_places(level: MapLevel, period: Period) -> list[MapPlace]:
    """사건을 지도 단계에 맞는 원으로 모아 센다."""
    groups = defaultdict(list)
    for story in STORIES:
        articles = _articles_of(story, period)
        if story.place_id and articles:
            groups[place_on_map(story.place_id, level)].append((story, articles))

    result = []
    for place_id, stories in groups.items():
        # 가장 최근에 기사가 나온 사건. 같으면 번호가 큰 사건. (기사는 최신순이라 첫 기사가 가장 최근)
        top, _ = max(stories, key=lambda item: (item[1][0].seen_at, item[0].id))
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
                article_count=sum(len(articles) for _, articles in stories),
                top_story=TopStory(id=str(top.id), title=top.title),
            )
        )
    return sorted(result, key=lambda p: (-p.story_count, p.id))


def get_place(place_id: str) -> Place | None:
    record = PLACES.get(place_id)
    return Place.model_validate(record, from_attributes=True) if record else None


def _summary(story: FakeStory, articles: list[FakeArticle]) -> StorySummary:
    return StorySummary(
        id=str(story.id),
        title=story.title,
        place_status=story.status,
        place=get_place(story.place_id) if story.place_id else None,
        article_count=len(articles),
        outlet_count=len({article.outlet_name for article in articles}),
        first_seen_at=articles[-1].seen_at if articles else None,
        last_seen_at=articles[0].seen_at if articles else None,
    )


def story_position(story: StorySummary) -> Position:
    return story.last_seen_at, story.id


def article_position(article: Article) -> Position:
    return article.seen_at, str(article.id)


def _cut(items: list, position_of, limit: int, after: Position | None) -> tuple[list, bool]:
    """최신순으로 놓고, after 다음부터 limit개를 자른다."""

    def order(position: Position):
        seen_at, item_id = position
        return seen_at, item_id.zfill(40)  # 앞을 0으로 채워 글자 "9"가 "10"보다 커지지 않게 한다

    items = sorted(items, key=lambda item: order(position_of(item)), reverse=True)
    if after:
        items = [item for item in items if order(position_of(item)) < order(after)]
    return items[:limit], len(items) > limit


def _is_inside(place_id: str, outer_id: str) -> bool:
    """place_id가 outer_id와 같거나 그 하위 지역인지."""
    current: str | None = place_id
    while current:
        if current == outer_id:
            return True
        current = PLACES[current].parent_id
    return False


def find_place_stories(
    place_id: str, map_level: MapLevel | None, period: Period, limit: int, after: Position | None
) -> tuple[int, list[StorySummary], bool]:
    """지역의 사건. map_level이 있으면 그 단계의 지도에서 같은 원에 모인 사건만."""
    found = []
    for story in STORIES:
        if story.place_id is None:
            continue
        if map_level:
            matched = place_on_map(story.place_id, map_level) == place_id
        else:
            matched = _is_inside(story.place_id, place_id)
        articles = _articles_of(story, period) if matched else []
        if articles:
            found.append(_summary(story, articles))
    return len(found), *_cut(found, story_position, limit, after)


def find_unplaced_stories(
    status: str | None, period: Period, limit: int, after: Position | None
) -> tuple[int, list[StorySummary], bool]:
    """장소가 없거나(none) 정하지 못한(hold) 사건."""
    found = []
    for story in STORIES:
        if story.status == "located" or (status and story.status != status):
            continue
        articles = _articles_of(story, period)
        if articles:
            found.append(_summary(story, articles))
    return len(found), *_cut(found, story_position, limit, after)


def get_story(story_id: str, period: Period) -> StorySummary | None:
    story = next((s for s in STORIES if str(s.id) == story_id), None)
    return _summary(story, _articles_of(story, period)) if story else None


def find_story_articles(
    story_id: str, period: Period, limit: int, after: Position | None
) -> tuple[list[Article], bool]:
    story = next(s for s in STORIES if str(s.id) == story_id)
    place = get_place(story.place_id) if story.place_id else None
    articles = [
        Article(
            id=article.id,
            title=article.title,
            outlet_name=article.outlet_name,
            url=article.url,
            seen_at=article.seen_at,
            published_at=None,  # 수집 자료에 발행 시각이 없는 경우가 많다
            place_status=story.status,
            place=place,
        )
        for article in _articles_of(story, period)
    ]
    return _cut(articles, article_position, limit, after)


def search_stories(
    q: str, period: Period, limit: int, after: Position | None
) -> tuple[int, list[SearchItem], bool]:
    """기사 제목 중 하나라도 q를 포함하는 사건. 맞은 기사 중 가장 최근 것을 함께 보낸다."""
    found = []
    for story in STORIES:
        articles = _articles_of(story, period)
        matched = next((a for a in articles if q.casefold() in a.title.casefold()), None)
        if matched:
            found.append(
                SearchItem(
                    story=_summary(story, articles),
                    matched_article_id=matched.id,
                    matched_title=matched.title,
                )
            )
    return len(found), *_cut(found, lambda item: story_position(item.story), limit, after)


def search_places(q: str, limit: int) -> list[PlaceMatch]:
    """이름이나 별칭으로 장소를 찾는다. 똑같은 이름, 앞부분이 같은 이름, 일부가 같은 이름 순서."""
    word = q.casefold()

    def rank(name: str) -> int:
        name = name.casefold()
        if name == word:
            return 0
        if name.startswith(word):
            return 1
        return 2 if word in name else 3  # 3은 맞지 않음

    found = []
    for record in PLACES.values():
        # 이름과 별칭 중 가장 잘 맞는 것을 고른다. 같으면 앞에 있는 이름이 이긴다.
        best = min([record.name, *record.aliases], key=rank)
        if rank(best) < 3:
            found.append((rank(best), record.name, record.id, best, record))
    found.sort(key=lambda item: item[:3])
    return [
        PlaceMatch(
            place=get_place(record.id),
            display_name=record.display_name,
            matched_alias=None if best == record.name else best,
        )
        for _, _, _, best, record in found[:limit]
    ]


def article_exists(article_id: UUID, today: Period) -> bool:
    for days_ago in range(FAKE_DAYS):
        shift = timedelta(days=days_ago)
        period = Period(today.start - shift, today.end - shift, today.now)
        if any(a.id == article_id for story in STORIES for a in _articles_of(story, period)):
            return True
    return False


# DB가 생기기 전까지 신고를 기억해 두는 곳. 서버를 끄면 사라진다.
_reports: list[tuple[ReportData, ReportRequest]] = []


def add_report(report: ReportRequest, now: datetime) -> ReportData:
    saved = ReportData(
        id=str(len(_reports) + 1), status="open", created_at=now.replace(microsecond=0)
    )
    _reports.append((saved, report))
    return saved
