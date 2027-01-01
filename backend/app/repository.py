"""데이터를 API에 맞는 모양으로 만드는 곳. DB에서 읽는 SQL은 queries.py에 있다.

하루의 사건은 많아도 수천 개라, 하루치를 읽은 뒤 묶고 정렬하고 나누는 일은 파이썬으로 한다.
모든 조회는 start 이상 end 미만에 수집된 기사만 본다. 목록은 (이번에 보낼 것, 뒤에 더 있는지)를 돌려준다.
"""
from collections import defaultdict
from dataclasses import dataclass
from datetime import date, datetime
from uuid import UUID

from . import queries
from .pagination import Position
from .places import PLACES, is_fallback, place_on_map
from .queries import StoryRow
from .schemas import (
    Article,
    Category,
    CountryLink,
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

MAX_LINKS = 15  # 지도에 선이 너무 많아지지 않게 한다
FILES_PER_DAY = 96  # GDELT는 15분마다 파일을 하나씩 낸다


@dataclass(frozen=True)
class Period:
    start: datetime
    end: datetime


def get_last_updated_at() -> datetime | None:
    updated_at = queries.last_updated_at()
    return updated_at and updated_at.replace(microsecond=0)


def get_coverage(period: Period, today: date) -> dict[date, CoverageStatus]:
    """날짜별로 뉴스를 얼마나 모았는지. 없는 날짜는 아직 처리한 파일이 없다는 뜻이다."""
    coverage = {
        day: "complete" if files >= FILES_PER_DAY else "partial"
        for day, files in queries.count_files_by_day(period.start, period.end).items()
    }
    coverage[today] = "partial"  # 오늘은 아직 끝나지 않아 항상 일부다
    return coverage


def get_day_counts(period: Period) -> dict[date, tuple[int, int]]:
    """날짜별 사건 수와 기사 수. 지도에 없는 장소 미확정 사건도 센다."""
    return queries.count_by_day(period.start, period.end)


def get_map_places(
    level: MapLevel, period: Period, category: Category | None
) -> list[MapPlace]:
    """사건을 지도 단계에 맞는 원으로 모아 센다."""
    groups = defaultdict(list)
    for story in queries.load_stories(period.start, period.end, category):
        if story.place_id:
            groups[place_on_map(story.place_id, level)].append(story)

    result = []
    for place_id, stories in groups.items():
        # 가장 최근에 기사가 나온 사건. 같으면 번호가 큰 사건. (기사는 최신순이라 첫 기사가 가장 최근)
        top = max(stories, key=lambda story: (story.articles[0].seen_at, story.id))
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
                article_count=sum(len(story.articles) for story in stories),
                top_story=TopStory(id=str(top.id), title=top.title),
            )
        )
    return sorted(result, key=lambda p: (-p.story_count, p.id))


def get_place(place_id: str) -> Place | None:
    record = PLACES.get(place_id)
    return Place.model_validate(record, from_attributes=True) if record else None


def _summary(story: StoryRow) -> StorySummary:
    articles = story.articles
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
    place_id: str,
    map_level: MapLevel | None,
    period: Period,
    category: Category | None,
    limit: int,
    after: Position | None,
) -> tuple[int, list[StorySummary], bool]:
    """지역의 사건. map_level이 있으면 그 단계의 지도에서 같은 원에 모인 사건만."""
    found = []
    for story in queries.load_stories(period.start, period.end, category):
        if story.place_id is None:
            continue
        if map_level:
            matched = place_on_map(story.place_id, map_level) == place_id
        else:
            matched = _is_inside(story.place_id, place_id)
        if matched:
            found.append(_summary(story))
    return len(found), *_cut(found, story_position, limit, after)


def find_unplaced_stories(
    status: str | None, period: Period, category: Category | None, limit: int, after: Position | None
) -> tuple[int, list[StorySummary], bool]:
    """장소가 없거나(none) 정하지 못한(hold) 사건."""
    found = [
        _summary(story)
        for story in queries.load_stories(period.start, period.end, category)
        if story.status != "located" and status in (None, story.status)
    ]
    return len(found), *_cut(found, story_position, limit, after)


def get_story(
    story_id: str, period: Period, limit: int, after: Position | None
) -> tuple[StorySummary, list[Article], bool] | None:
    """사건 하나와 고른 날짜의 기사."""
    story = queries.load_story(story_id, period.start, period.end)
    if story is None:
        return None
    articles = [
        Article(
            id=article.id,
            title=article.title,
            outlet_name=article.outlet_name,
            url=article.url,
            seen_at=article.seen_at,
            published_at=article.published_at,
            place_status=article.status,
            place=get_place(article.place_id) if article.place_id else None,
        )
        for article in story.articles
    ]
    return _summary(story), *_cut(articles, article_position, limit, after)


def get_story_countries(story_id: str, period: Period) -> list[Place] | None:
    """사건의 기사에 나온 나라들. 대표 장소의 나라가 있으면 맨 앞에 둔다."""
    story = queries.load_story(story_id, period.start, period.end)
    if story is None:
        return None
    codes = queries.load_story_countries(story.id, period.start, period.end)
    if story.place_id:
        main = PLACES[story.place_id].country_code
        codes = [main, *(code for code in codes if code != main)]
    return [place for code in codes if (place := get_place(code))]


def get_country_links(period: Period, category: Category | None) -> list[CountryLink]:
    """하루 동안 같은 사건에 가장 많이 함께 나온 나라의 짝."""
    pairs = queries.load_country_pairs(period.start, period.end, category, MAX_LINKS)
    return [
        CountryLink(places=(get_place(one), get_place(other)), story_count=count)
        for one, other, count in pairs
        if one in PLACES and other in PLACES
    ]


def search_stories(
    q: str, period: Period, category: Category | None, limit: int, after: Position | None
) -> tuple[int, list[SearchItem], bool]:
    """기사 제목 중 하나라도 q를 포함하는 사건. 맞은 기사 중 가장 최근 것을 함께 보낸다."""
    found = []
    for story in queries.load_stories(period.start, period.end, category):
        matched = next((a for a in story.articles if q.casefold() in a.title.casefold()), None)
        if matched:
            found.append(
                SearchItem(
                    story=_summary(story),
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


def article_exists(article_id: UUID) -> bool:
    return queries.article_exists(article_id)


# 신고를 기억해 두는 곳. 서버를 끄면 사라진다.
# DB의 reports 표는 회원만 신고할 수 있어서, 로그인 없이 받도록 고친 뒤에 옮긴다.
_reports: list[tuple[ReportData, ReportRequest]] = []


def add_report(report: ReportRequest, now: datetime) -> ReportData:
    saved = ReportData(
        id=str(len(_reports) + 1), status="open", created_at=now.replace(microsecond=0)
    )
    _reports.append((saved, report))
    return saved
