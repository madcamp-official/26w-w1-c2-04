"""테스트용 가짜 뉴스. queries.py와 같은 이름의 함수를 두어 DB 대신 쓴다. 제목과 언론사는 모두 지어낸 것이다."""
from dataclasses import dataclass
from datetime import UTC, date, datetime, timedelta, timezone
from uuid import NAMESPACE_URL, UUID, uuid5

from app.queries import ArticleRow, StoryRow
from app.schemas import PlaceStatus

KST = timezone(timedelta(hours=9))
# 가짜 뉴스는 오늘을 포함한 최근 7일에만 있다.
FAKE_DAYS = 7
OUTLETS = ["예시일보", "예시신문", "가상뉴스", "가상경제", "예시방송"]
# 같은 사건을 언론사마다 다르게 쓴 것처럼 보이게 하는 제목 틀
TITLES = ["{}", "[현장] {}", "{}…관심 이어져", "[종합] {}", "{}, 직접 가 보니"]


@dataclass(frozen=True)
class FakeStory:
    id: int
    title: str
    place_id: str | None  # None이면 지도에 찍지 않는 사건
    minutes_ago: tuple[int, ...]  # 기사마다 "하루의 끝에서 몇 분 전에 수집됐는지"
    status: PlaceStatus = "located"


def fake_articles(
    story: FakeStory, start: datetime, end: datetime, now: datetime
) -> list[ArticleRow]:
    """start 이상 end 미만에 수집된 것처럼 기사를 만든다. 최신순."""
    days_ago = (now - start).days
    # 날짜를 바꾸면 지도가 달라지도록, 지난 날짜에서는 사건을 3개 중 1개씩 뺀다.
    if days_ago >= FAKE_DAYS or (days_ago > 0 and (story.id + days_ago) % 3 == 0):
        return []
    passed = min(end, now) - start
    day = start + timedelta(hours=9)  # 주소에는 한국 날짜를 넣는다
    articles = []
    for i, minutes in enumerate(sorted(story.minutes_ago)):
        url = f"https://example.com/news/{day:%Y%m%d}-{story.id}-{i + 1}"
        articles.append(
            ArticleRow(
                id=uuid5(NAMESPACE_URL, url),  # 같은 주소면 언제나 같은 번호가 나온다
                title=TITLES[i].format(story.title),
                outlet_name=OUTLETS[(story.id + i) % len(OUTLETS)],
                url=url,
                seen_at=(start + passed * (1 - minutes / 1440)).replace(microsecond=0),
                published_at=None,
                status=story.status,
                place_id=story.place_id,
            )
        )
    return articles


STORIES = [
    # 국내 10개
    FakeStory(1, "해운대 해맞이 행사에 인파", "KR-26350", (20, 65, 140)),
    FakeStory(2, "해운대 해변 산책로 새 단장", "KR-26350", (300, 410)),
    FakeStory(3, "부산 겨울 축제 일정 공개", "KR-26", (90, 200)),
    FakeStory(4, "마포구 작은 도서관 문 열어", "KR-11440", (45,)),
    FakeStory(5, "종로구 한옥 골목 걷기 행사", "KR-11110", (150, 180, 600)),
    FakeStory(6, "유성구 과학 체험관 새해 프로그램", "KR-30200", (30, 75)),
    FakeStory(7, "강릉 커피 거리 방문객 늘어", "KR-51150", (500,)),
    FakeStory(8, "제주시 감귤 직거래 장터", "KR-50110", (240, 260, 290, 700)),
    FakeStory(9, "경주 박물관 야간 개장", "KR-47130", (800, 1000)),
    FakeStory(10, "한국 대표팀 평가전 명단 발표", "KR", (55, 60, 85, 120)),
    # 해외 8개
    FakeStory(11, "도쿄 과학관 새 전시 시작", "JP-TOKYO", (110, 130)),
    FakeStory(12, "일본 전국 눈 소식", "JP", (35, 400, 420)),
    FakeStory(13, "뉴욕 새해맞이 행사 열려", "US-NEWYORK", (25, 50, 95, 160, 210)),
    FakeStory(14, "미국 우주 탐사 계획 발표", "US", (350, 380)),
    FakeStory(15, "파리 미술관 무료 개방", "FR-PARIS", (270, 330)),
    FakeStory(16, "카이로 고대 유물 특별전", "EG-CAIRO", (620,)),
    FakeStory(17, "시드니 불꽃놀이에 관광객 몰려", "AU-SYDNEY", (720, 760, 900)),
    FakeStory(18, "브라질 커피 수확량 증가", "BR", (1100,)),
    # 지도에 찍지 않는 사건 2개
    FakeStory(19, "새해 달라지는 생활 제도", None, (80, 100), "none"),
    FakeStory(20, "겨울철 건강 관리법", None, (450,), "hold"),
]


# 아래는 queries.py와 이름, 입력, 출력이 같은 함수다.


def last_updated_at() -> datetime:
    now = datetime.now(UTC)
    return now.replace(minute=now.minute // 15 * 15, second=0, microsecond=0)


def _row(story: FakeStory, start: datetime, end: datetime) -> StoryRow:
    articles = fake_articles(story, start, end, last_updated_at())
    return StoryRow(story.id, story.title, story.status, story.place_id, articles)


def load_stories(start: datetime, end: datetime) -> list[StoryRow]:
    return [row for story in STORIES if (row := _row(story, start, end)).articles]


def load_story(story_id: str, start: datetime, end: datetime) -> StoryRow | None:
    return next((_row(s, start, end) for s in STORIES if str(s.id) == story_id), None)


def _days(start: datetime, end: datetime) -> list[tuple[date, list[StoryRow]]]:
    starts = [start + timedelta(days=i) for i in range((end - start).days)]
    return [(s.astimezone(KST).date(), load_stories(s, s + timedelta(days=1))) for s in starts]


def count_by_day(start: datetime, end: datetime) -> dict[date, tuple[int, int]]:
    return {
        day: (len(rows), sum(len(row.articles) for row in rows))
        for day, rows in _days(start, end)
    }


def count_files_by_day(start: datetime, end: datetime) -> dict[date, int]:
    return {day: 96 for day, rows in _days(start, end) if rows}


def article_exists(article_id: UUID) -> bool:
    end = datetime.now(KST).replace(hour=0, minute=0, second=0, microsecond=0) + timedelta(days=1)
    days = _days(end - timedelta(days=FAKE_DAYS), end)
    return any(a.id == article_id for _, rows in days for row in rows for a in row.articles)
