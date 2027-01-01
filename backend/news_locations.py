import json
import re
import unicodedata

from collections import defaultdict
from dataclasses import dataclass, asdict
from pathlib import Path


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
    admin2_code: str | None = None
    parent_id: str | None = None


DATA = json.loads(
    Path(__file__)
    .with_name("places.json")
    .read_text(encoding="utf-8-sig")
)

RAW = {p["id"]: p for p in DATA}

LEVELS = {
    "country": "country",
    "city": "city",
    "sido": "admin1",
    "sigungu": "admin2"
}

# 기존 해외 기사 분류 호환용 추가 별칭
EXTRA = {
    "KR": ("South Korea", "Republic of Korea"),
    "KP": ("North Korea", "평양", "Pyongyang"),
    "US": ("United States", "USA", "U.S.", "US",
           "워싱턴", "캘리포니아", "로스앤젤레스", "Los Angeles"),
    "GB": ("United Kingdom", "Britain", "UK", "런던", "London"),
    "CN": ("China", "베이징", "Beijing", "상하이", "Shanghai"),
    "JP": ("Japan",),
    "TW": ("Taiwan", "타이베이", "Taipei"),
    "FR": ("France",),
    "DE": ("Germany", "베를린", "Berlin"),
    "CA": ("Canada",),
    "MX": ("Mexico",),
    "BR": ("Brazil", "상파울루"),
    "AR": ("Argentina", "부에노스아이레스"),
    "CL": ("Chile",),
    "VE": ("Venezuela",),
    "IT": ("Italy", "로마", "Rome"),
    "ES": ("Spain", "마드리드", "Madrid"),
    "UA": ("Ukraine", "키이우", "키예프", "Kyiv", "Kiev"),
    "RU": ("Russia", "모스크바", "Moscow"),
    "PL": ("Poland",),
    "TR": ("Turkey", "Türkiye", "터키", "이스탄불"),
    "IL": ("Israel",),
    "PS": ("Palestine", "가자지구", "Gaza"),
    "IR": ("Iran", "테헤란", "Tehran"),
    "IQ": ("Iraq",),
    "SY": ("Syria",),
    "LB": ("Lebanon", "베이루트"),
    "SA": ("Saudi Arabia", "사우디"),
    "IN": ("India", "뉴델리"),
    "PK": ("Pakistan",),
    "AF": ("Afghanistan",),
    "BD": ("Bangladesh",),
    "VN": ("Vietnam", "하노이"),
    "TH": ("Thailand", "방콕"),
    "MM": ("Myanmar",),
    "ID": ("Indonesia", "자카르타"),
    "PH": ("Philippines",),
    "AU": ("Australia",),
    "NZ": ("New Zealand",),
    "EG": ("Egypt",),
    "ZA": ("South Africa", "남아공"),
    "NG": ("Nigeria",),
    "KE": ("Kenya", "나이로비"),
    "SD": ("Sudan",),
    "JP-TOKYO": ("Tokyo",),
    "US-NEWYORK": ("New York",),
    "FR-PARIS": ("Paris",),
    "EG-CAIRO": ("Cairo",),
    "AU-SYDNEY": ("Sydney",),
    "KR-11": ("Seoul",),
    "KR-26": ("Busan",),
    "KR-27": ("Daegu",),
    "KR-28": ("Incheon",),
    "KR-30": ("Daejeon",),
    "KR-31": ("Ulsan",),
    "KR-36": ("Sejong",),
    "KR-41": ("Gyeonggi",),
    "KR-51": ("Gangwon",),
    "KR-50": ("Jeju",),
}


def normalize(value):
    return unicodedata.normalize(
        "NFC",
        value or ""
    ).strip()


def base_aliases(place):
    return {
        normalize(value)
        for value in (
            place["name"],
            *place.get("aliases", []),
            *EXTRA.get(place["id"], ())
        )
        if value
    }


def make_location(place):

    level = place["level"]
    place_id = place["id"]
    parent = place.get("parent_id")
    aliases = base_aliases(place)
    name = place["name"]

    if level == "sigungu":

        prefixes = base_aliases(RAW[parent])

        # 광주·전남 통합 지역 처리
        if parent == "KR-12":

            prefixes -= {
                "광주", "광주광역시",
                "전남", "전라남도"
            }

            if name in {
                "동구", "서구", "남구",
                "북구", "광산구"
            }:
                prefixes |= {"광주", "광주광역시"}
            else:
                prefixes |= {"전남", "전라남도"}

        short = (
            name[:-1]
            if name.endswith(("시", "군", "구"))
            and len(name) > 2
            else name
        )

        if (
            name.endswith("시")
            and short not in prefixes
            and short not in {"세종", "제주"}
        ):
            aliases.add(short)

        # 서울 강남구, 서울강남구, 서울 강남 등
        for prefix in prefixes:
            for suffix in {name, short}:
                aliases.add(prefix + " " + suffix)
                aliases.add(prefix + suffix)

    elif level == "sido" and place_id == "KR-41":

        # 경기 침체, 축구 경기 등의 오분류 방지
        aliases.discard("경기")

    return Location(
        id=place_id,
        name=name,
        kind=LEVELS[level],
        country_code=place["country_code"],
        latitude=place["lat"],
        longitude=place["lng"],
        aliases=tuple(sorted(aliases)),
        admin1_code=(
            place_id if level == "sido"
            else parent if level == "sigungu"
            else None
        ),
        admin2_code=(
            place_id if level == "sigungu"
            else None
        ),
        parent_id=parent
    )


LOCATIONS = [
    make_location(place)
    for place in DATA
]

BY_ID = {
    loc.id: loc
    for loc in LOCATIONS
}


def alias_pattern(alias):

    flags = (
        0
        if alias.isascii()
        and alias.isupper()
        and len(alias) <= 4
        else re.IGNORECASE
    )

    suffix = (
        "에서부터|에서는|에서도|에게서|"
        "으로는|으로도|으로|에서|까지|"
        "부터|에는|에도|에게|은|는|이|"
        "가|을|를|의|에|와|과|도|로|발|서"
    )

    if alias.endswith(("시", "군", "구")):
        suffix += "|청|의회|교육청|경찰서|소방서"

    return re.compile(
        r"(?<![가-힣A-Za-z0-9])"
        + re.escape(alias)
        + r"(?=$|[^가-힣A-Za-z0-9]|(?:"
        + suffix
        + r")(?=$|[^가-힣A-Za-z0-9]))",
        flags
    )


ALIASES = defaultdict(set)

for loc in LOCATIONS:
    for alias in loc.aliases:
        ALIASES[alias].add(loc.id)


PATTERNS = [
    (alias_pattern(alias), ids)
    for alias, ids in ALIASES.items()
]


def is_ancestor(ancestor, child):

    parent = BY_ID[child].parent_id

    while parent:

        if parent == ancestor:
            return True

        parent = BY_ID[parent].parent_id

    return False


def most_specific(ids):

    return [
        loc
        for loc in LOCATIONS
        if loc.id in ids
        and not any(
            is_ancestor(loc.id, other)
            for other in ids
            if other != loc.id
        )
    ]


def locate_all(title, summary=""):

    text = normalize(title) + "\n" + normalize(summary)

    spans = defaultdict(set)

    for pattern, ids in PATTERNS:

        for match in pattern.finditer(text):

            spans[match.span()].update(ids)

    matches = []

    # 서로 겹치는 지명은 더 긴 지명을 우선
    ordered_spans = sorted(
        spans.items(),
        key=lambda item: (
            -(item[0][1] - item[0][0]),
            item[0][0]
        )
    )

    for (start, end), ids in ordered_spans:

        if not any(
            start < e and end > s
            for s, e, _ in matches
        ):
            matches.append((start, end, ids))

    matches = [
        (
            start,
            end,
            {loc.id for loc in most_specific(ids)}
        )
        for start, end, ids in matches
    ]

    resolved = {
        next(iter(ids))
        for _, _, ids in matches
        if len(ids) == 1
    }

    context = resolved.copy()

    # 중구, 북구, 고성군 등 중복 지명 처리
    for _, _, ids in matches:

        if len(ids) > 1:

            candidates = {
                place_id
                for place_id in ids
                if any(
                    BY_ID[place_id].parent_id == BY_ID[r].id
                    or (
                        BY_ID[place_id].admin1_code
                        and BY_ID[place_id].admin1_code
                        == BY_ID[r].admin1_code
                    )
                    for r in context
                    if place_id != r
                )
            }

            if len(candidates) == 1:
                resolved.update(candidates)

    return most_specific(resolved)


def public_locations():

    return [
        {
            key: value
            for key, value in asdict(loc).items()
            if key != "aliases"
        }
        for loc in LOCATIONS
    ]