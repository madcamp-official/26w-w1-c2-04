"""Small, explicit gazetteer. Coordinates are representative points, not event sites.

Add aliases here to expand coverage. Ambiguous names (Georgia, Washington, etc.)
are intentionally omitted. No external geocoder or API key is required.
"""
from dataclasses import dataclass, asdict
from korea_regions import KOREA_REGIONS
import re

@dataclass(frozen=True)
class Location:
    id: str
    name: str
    kind: str
    country_code: str
    latitude: float
    longitude: float
    aliases: tuple[str, ...]
    admin1_code: str | None = None


# id, Korean label, ISO country code, latitude, longitude, aliases
COUNTRIES = [
    ('KR', '대한민국', 36.5, 127.8, ('대한민국', '한국', 'South Korea')),
    ('KP', '북한', 40.0, 127.0, ('북한', 'North Korea')),
    ('JP', '일본', 36.2, 138.3, ('일본', 'Japan')),
    ('CN', '중국', 35.9, 104.2, ('중국', 'China')),
    ('TW', '대만', 23.7, 121.0, ('대만', 'Taiwan')),
    ('US', '미국', 39.8, -98.6, ('미국', 'United States', 'USA', 'U.S.', 'US')),
    ('CA', '캐나다', 56.1, -106.3, ('캐나다', 'Canada')),
    ('MX', '멕시코', 23.6, -102.6, ('멕시코', 'Mexico')),
    ('BR', '브라질', -14.2, -51.9, ('브라질', 'Brazil')),
    ('AR', '아르헨티나', -38.4, -63.6, ('아르헨티나', 'Argentina')),
    ('CL', '칠레', -35.7, -71.5, ('칠레', 'Chile')),
    ('VE', '베네수엘라', 6.4, -66.6, ('베네수엘라', 'Venezuela')),
    ('GB', '영국', 55.4, -3.4, ('영국', 'United Kingdom', 'Britain', 'UK')),
    ('FR', '프랑스', 46.6, 2.2, ('프랑스', 'France')),
    ('DE', '독일', 51.2, 10.5, ('독일', 'Germany')),
    ('IT', '이탈리아', 41.9, 12.6, ('이탈리아', 'Italy')),
    ('ES', '스페인', 40.5, -3.7, ('스페인', 'Spain')),
    ('UA', '우크라이나', 48.4, 31.2, ('우크라이나', 'Ukraine')),
    ('RU', '러시아', 61.5, 105.3, ('러시아', 'Russia')),
    ('PL', '폴란드', 51.9, 19.1, ('폴란드', 'Poland')),
    ('TR', '튀르키예', 39.0, 35.2, ('튀르키예', '터키', 'Turkey', 'Türkiye')),
    ('IL', '이스라엘', 31.0, 34.9, ('이스라엘', 'Israel')),
    ('PS', '팔레스타인', 31.9, 35.2, ('팔레스타인', 'Palestine')),
    ('IR', '이란', 32.4, 53.7, ('이란', 'Iran')),
    ('IQ', '이라크', 33.2, 43.7, ('이라크', 'Iraq')),
    ('SY', '시리아', 35.0, 38.0, ('시리아', 'Syria')),
    ('LB', '레바논', 33.9, 35.9, ('레바논', 'Lebanon')),
    ('SA', '사우디아라비아', 23.9, 45.1, ('사우디', 'Saudi Arabia')),
    ('IN', '인도', 20.6, 79.0, ('인도', 'India')),
    ('PK', '파키스탄', 30.4, 69.3, ('파키스탄', 'Pakistan')),
    ('AF', '아프가니스탄', 33.9, 67.7, ('아프가니스탄', 'Afghanistan')),
    ('BD', '방글라데시', 23.7, 90.4, ('방글라데시', 'Bangladesh')),
    ('VN', '베트남', 14.1, 108.3, ('베트남', 'Vietnam')),
    ('TH', '태국', 15.9, 100.9, ('태국', 'Thailand')),
    ('MM', '미얀마', 21.9, 95.9, ('미얀마', 'Myanmar')),
    ('ID', '인도네시아', -0.8, 113.9, ('인도네시아', 'Indonesia')),
    ('PH', '필리핀', 12.9, 121.8, ('필리핀', 'Philippines')),
    ('AU', '호주', -25.3, 133.8, ('호주', 'Australia')),
    ('NZ', '뉴질랜드', -40.9, 174.9, ('뉴질랜드', 'New Zealand')),
    ('EG', '이집트', 26.8, 30.8, ('이집트', 'Egypt')),
    ('ZA', '남아프리카공화국', -30.6, 22.9, ('남아공', '남아프리카공화국', 'South Africa')),
    ('NG', '나이지리아', 9.1, 8.7, ('나이지리아', 'Nigeria')),
    ('KE', '케냐', -0.02, 37.9, ('케냐', 'Kenya')),
    ('SD', '수단', 12.9, 30.2, ('수단', 'Sudan')),
]
CITIES = [
    ('seoul', '서울', 'KR', 37.5665, 126.978, ('서울', 'Seoul')),
    ('pyongyang', '평양', 'KP', 39.0392, 125.7625, ('평양', 'Pyongyang')),
    ('tokyo', '도쿄', 'JP', 35.6762, 139.6503, ('도쿄', 'Tokyo')),
    ('beijing', '베이징', 'CN', 39.9042, 116.4074, ('베이징', 'Beijing')),
    ('shanghai', '상하이', 'CN', 31.2304, 121.4737, ('상하이', 'Shanghai')),
    ('hong-kong', '홍콩', 'CN', 22.3193, 114.1694, ('홍콩', 'Hong Kong')),
    ('taipei', '타이베이', 'TW', 25.033, 121.5654, ('타이베이', 'Taipei')),
    ('new-york', '뉴욕', 'US', 40.7128, -74.006, ('뉴욕', 'New York')),
    ('los-angeles', '로스앤젤레스', 'US', 34.0522, -118.2437, ('로스앤젤레스', 'Los Angeles')),
    ('london', '런던', 'GB', 51.5074, -0.1278, ('런던', 'London')),
    ('paris', '파리', 'FR', 48.8566, 2.3522, ('파리', 'Paris')),
    ('berlin', '베를린', 'DE', 52.52, 13.405, ('베를린', 'Berlin')),
    ('rome', '로마', 'IT', 41.9028, 12.4964, ('로마', 'Rome')),
    ('madrid', '마드리드', 'ES', 40.4168, -3.7038, ('마드리드', 'Madrid')),
    ('kyiv', '키이우', 'UA', 50.4501, 30.5234, ('키이우', '키예프', 'Kyiv', 'Kiev')),
    ('moscow', '모스크바', 'RU', 55.7558, 37.6173, ('모스크바', 'Moscow')),
    ('istanbul', '이스탄불', 'TR', 41.0082, 28.9784, ('이스탄불', 'Istanbul')),
    ('gaza', '가자지구', 'PS', 31.5, 34.47, ('가자지구', 'Gaza')),
    ('tehran', '테헤란', 'IR', 35.6892, 51.389, ('테헤란', 'Tehran')),
    ('beirut', '베이루트', 'LB', 33.8938, 35.5018, ('베이루트', 'Beirut')),
    ('new-delhi', '뉴델리', 'IN', 28.6139, 77.209, ('뉴델리', 'New Delhi')),
    ('bangkok', '방콕', 'TH', 13.7563, 100.5018, ('방콕', 'Bangkok')),
    ('hanoi', '하노이', 'VN', 21.0278, 105.8342, ('하노이', 'Hanoi')),
    ('jakarta', '자카르타', 'ID', -6.2088, 106.8456, ('자카르타', 'Jakarta')),
    ('sydney', '시드니', 'AU', -33.8688, 151.2093, ('시드니', 'Sydney')),
    ('cairo', '카이로', 'EG', 30.0444, 31.2357, ('카이로', 'Cairo')),
    ('nairobi', '나이로비', 'KE', -1.2921, 36.8219, ('나이로비', 'Nairobi')),
    ('sao-paulo', '상파울루', 'BR', -23.5505, -46.6333, ('상파울루', 'São Paulo', 'Sao Paulo')),
    ('buenos-aires', '부에노스아이레스', 'AR', -34.6037, -58.3816, ('부에노스아이레스', 'Buenos Aires')),
]
LOCATIONS = [
    Location(
        code, name, 'country', code,
        lat, lon, aliases
    )
    for code, name, lat, lon, aliases in COUNTRIES
] + [
    Location(
        key, name, 'city', code,
        lat, lon, aliases
    )
    for key, name, code, lat, lon, aliases in CITIES
    if key != 'seoul'
] + [
    Location(
        code, name, 'admin1', 'KR',
        lat, lon, aliases, code
    )
    for code, name, lat, lon, aliases in KOREA_REGIONS
]


def alias_pattern(alias: str) -> re.Pattern:
    if re.search('[가-힣]', alias):
        # Permit Korean particles but avoid 인도 matching 인도네시아, 파리 matching 파리바.
        return re.compile(r'(?<![가-힣A-Za-z])' + re.escape(alias)
                          + r'(?=$|[^가-힣A-Za-z]|(?:에서|으로|은|는|이|가|을|를|의|에|와|과|도|로|발|서)(?=$|[^가-힣A-Za-z]))')
    # Short abbreviations stay case-sensitive (US must not match the pronoun us).
    flags = 0 if len(alias) <= 4 and alias.isupper() else re.IGNORECASE
    return re.compile(r'(?<![A-Za-z])' + re.escape(alias) + r'(?![A-Za-z])', flags)


PATTERNS = [(loc, [alias_pattern(a) for a in loc.aliases]) for loc in LOCATIONS]


def locate_all(title: str, summary: str = '') -> list[Location]:

    for text in (title, summary):
        matches = [
            loc for loc, patterns in PATTERNS
            if any(p.search(text) for p in patterns)
        ]

        if matches:
            specific_countries = {
                loc.country_code
                for loc in matches
                if loc.kind != 'country'
            }

            return [
                loc for loc in matches
                if loc.kind != 'country'
                or loc.country_code not in specific_countries
            ]

    return []

def public_locations() -> list[dict]:
    return [{k: v for k, v in asdict(loc).items() if k != 'aliases'} for loc in LOCATIONS]
