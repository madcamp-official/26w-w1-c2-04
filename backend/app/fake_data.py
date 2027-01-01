"""DB가 준비되기 전까지 쓰는 가짜 사건. 제목은 모두 지어낸 것이다. 장소는 places.py의 진짜 목록을 쓴다."""
from dataclasses import dataclass


@dataclass(frozen=True)
class FakeStory:
    id: int
    title: str
    place_id: str | None  # None이면 지도에 찍지 않는 사건(장소 없음·보류)
    minutes_ago: tuple[int, ...]  # 기사마다 "하루의 끝에서 몇 분 전에 수집됐는지"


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
    FakeStory(19, "새해 달라지는 생활 제도", None, (80, 100)),
    FakeStory(20, "겨울철 건강 관리법", None, (450,)),
]
