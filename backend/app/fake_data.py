"""DB가 준비되기 전까지 쓰는 가짜 데이터. 사건 제목은 모두 지어낸 것이다."""
from dataclasses import dataclass

from .schemas import Place


@dataclass(frozen=True)
class FakePlace:
    place: Place
    parent_id: str | None  # 한 단계 넓은 장소. 해운대구 -> 부산 -> 대한민국


@dataclass(frozen=True)
class FakeStory:
    id: int
    title: str
    place_id: str | None  # None이면 지도에 찍지 않는 사건(장소 없음·보류)
    minutes_ago: tuple[int, ...]  # 기사마다 "하루의 끝에서 몇 분 전에 수집됐는지"


def _place(id, name, full_name, level, lat, lng, parent_id=None):
    return FakePlace(
        Place(id=id, name=name, full_name=full_name, place_level=level, lat=lat, lng=lng),
        parent_id,
    )


# 장소 번호는 국내 KR-행정구역코드, 나라 ISO 두 글자로 가정했다.
# 해외 도시 번호(JP-TOKYO 등)는 아직 정해지지 않아 임시로 붙였다.
PLACES = {
    p.place.id: p
    for p in [
        _place("KR", "대한민국", "대한민국", "country", 36.5, 127.8),
        _place("KR-11", "서울", "서울", "sido", 37.57, 126.98, "KR"),
        _place("KR-11110", "종로구", "서울 종로구", "sigungu", 37.59, 126.98, "KR-11"),
        _place("KR-11440", "마포구", "서울 마포구", "sigungu", 37.56, 126.91, "KR-11"),
        _place("KR-26", "부산", "부산", "sido", 35.18, 129.07, "KR"),
        _place("KR-26350", "해운대구", "부산 해운대구", "sigungu", 35.16, 129.16, "KR-26"),
        _place("KR-30", "대전", "대전", "sido", 36.35, 127.38, "KR"),
        _place("KR-30200", "유성구", "대전 유성구", "sigungu", 36.36, 127.36, "KR-30"),
        _place("KR-47", "경북", "경북", "sido", 36.49, 128.89, "KR"),
        _place("KR-47130", "경주시", "경북 경주시", "sigungu", 35.86, 129.22, "KR-47"),
        _place("KR-50", "제주", "제주", "sido", 33.38, 126.55, "KR"),
        _place("KR-50110", "제주시", "제주 제주시", "sigungu", 33.50, 126.53, "KR-50"),
        _place("KR-51", "강원", "강원", "sido", 37.82, 128.16, "KR"),
        _place("KR-51150", "강릉시", "강원 강릉시", "sigungu", 37.75, 128.88, "KR-51"),
        _place("JP", "일본", "일본", "country", 36.2, 138.3),
        _place("JP-TOKYO", "도쿄", "일본 도쿄", "city", 35.68, 139.65, "JP"),
        _place("US", "미국", "미국", "country", 39.8, -98.6),
        _place("US-NEWYORK", "뉴욕", "미국 뉴욕", "city", 40.71, -74.01, "US"),
        _place("FR", "프랑스", "프랑스", "country", 46.6, 2.2),
        _place("FR-PARIS", "파리", "프랑스 파리", "city", 48.86, 2.35, "FR"),
        _place("EG", "이집트", "이집트", "country", 26.8, 30.8),
        _place("EG-CAIRO", "카이로", "이집트 카이로", "city", 30.04, 31.24, "EG"),
        _place("AU", "호주", "호주", "country", -25.3, 133.8),
        _place("AU-SYDNEY", "시드니", "호주 시드니", "city", -33.87, 151.21, "AU"),
        _place("BR", "브라질", "브라질", "country", -14.2, -51.9),
    ]
}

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
