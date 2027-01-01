import argparse
import re

from collections import Counter


CATEGORY_NAMES = {
    "politics": "정치",
    "economy": "경제",
    "society": "사회",
    "culture": "문화",
    "science_tech": "과학·기술",
    "sports": "스포츠",
    "other": "기타"
}


# 가중치, 동일 주제의 유사 키워드
RULES = {
    "politics": [
        (8, "선거|대선|총선|투표|election|elections|referendum"),
        (7, "국회|의회|탄핵|법안|parliament|senate|impeachment"),
        (7, "정상회담|외교|휴전|diplomacy|ceasefire|summit"),
        (6, "정당|여당|야당|정권|political party"),
        (6, "전쟁|국방|안보|war|defence|defense"),
        (1, "대통령|장관|총리|정부|president|minister|government")
    ],

    "economy": [
        (9, "관세|무역분쟁|tariff|tariffs|trade war"),
        (8, "금리|물가|인플레이션|interest rate|inflation"),
        (8, "증시|주가|주식|stock market|stocks"),
        (7, "수출|무역|환율|exports|imports|trade|exchange rate"),
        (7, "매출|영업이익|실적|revenue|earnings|profit"),
        (6, "경제|경제성장|경기침체|economy|recession"),
        (6, "일자리|실업|고용|employment|unemployment|jobs"),
        (6, "부동산|금융|은행|finance|banking|real estate"),
        (1, "기업|투자|시장|company|investment|market")
    ],

    "society": [
        (8, "화재|추돌사고|교통사고|fire|accident|collision"),
        (8, "기름유출|기름 유출|방제작업|oil spill"),
        (8, "폭우|지진|태풍|재난|flood|earthquake|disaster"),
        (7, "범죄|체포|재판|수사|crime|arrest|trial"),
        (7, "의료|감염|병원|hospital|healthcare|outbreak"),
        (6, "교육|입학|복지|education|school|welfare"),
        (6, "환경오염|기후변화|pollution|climate change"),
        (6, "시위|파업|protest|strike"),
        (1, "시민|주민|경찰|학생|citizens|police|students")
    ],

    "culture": [
        (8, "영화제|박스오피스|film festival|box office"),
        (7, "영화|드라마|film|movie|cinema"),
        (7, "공연|콘서트|음악|concert|music"),
        (7, "전시회|미술관|박물관|exhibition|museum"),
        (6, "문학|예술|문화유산|literature|art|heritage"),
        (6, "축제|관광|festival|tourism"),
        (1, "배우|가수|영화감독|actor|actress|singer")
    ],

    "science_tech": [
        (9, "인공지능|생성형 AI|AI|LLM|artificial intelligence"),
        (8, "반도체|semiconductor|microchip"),
        (8, "양자컴퓨터|quantum computing"),
        (7, "우주탐사|위성|spacecraft|satellite|space exploration"),
        (7, "로봇|자동화기술|robot|robotics"),
        (7, "사이버보안|해킹|cybersecurity|hacking"),
        (6, "소프트웨어|프로그래밍|software|programming"),
        (6, "과학|신기술|science|technology"),
        (1, "연구|개발|데이터|research|development|data")
    ],

    "sports": [
        (8, "월드컵|올림픽|world cup|olympics"),
        (8, "축구|football|soccer"),
        (8, "야구|baseball"),
        (8, "농구|basketball"),
        (8, "배구|volleyball"),
        (8, "테니스|tennis"),
        (7, "리그|챔피언십|league|championship"),
        (7, "메달|득점|결승전|medal|tournament"),
        (1, "선수|우승|athlete")
    ]
}


# GDELT 메타데이터의 주제 코드 매핑
THEME_RULES = {
    "politics": (
        "ELECTION",
        "LEGISLATION",
        "ARMEDCONFLICT",
        "TAX_POLITICAL_PARTY",
        "USPEC_POLITICS_GENERAL1",
        "WB_2470_PEACE_OPERATIONS_AND_CONFLICT_MANAGEMENT"
    ),

    "economy": (
        "ECON",
        "EPU_ECONOMY",
        "TAX_ECON",
        "WB_698_TRADE",
        "WB_2670_JOBS",
        "WB_1921_PRIVATE_SECTOR_DEVELOPMENT"
    ),

    "society": (
        "NATURAL_DISASTER",
        "MANMADE_DISASTER",
        "GENERAL_HEALTH",
        "MEDICAL",
        "EDUCATION",
        "SOC_GENERALCRIME",
        "UNGP_HEALTHCARE",
        "UNGP_CRIME_VIOLENCE"
    ),

    "culture": (
        "CULTURE",
        "TAX_FNCACT_ACTOR",
        "TAX_FNCACT_ACTRESS",
        "TAX_FNCACT_ARTIST",
        "TAX_FNCACT_SINGER",
        "TAX_FNCACT_FILMMAKER"
    ),

    "science_tech": (
        "SCIENCE",
        "CYBER_ATTACK",
        "WB_133_INFORMATION_AND_COMMUNICATION_TECHNOLOGIES"
    ),

    "sports": (
        "SPORT",
        "SPORTS",
        "TAX_FNCACT_ATHLETE",
        "TAX_FNCACT_FOOTBALLER",
        "TAX_FNCACT_SPORTSMAN"
    )
}


def compile_keyword(keyword):

    escaped = re.escape(keyword)

    if re.fullmatch(r"[A-Za-z0-9 ]+", keyword):
        return re.compile(
            r"(?<![A-Za-z0-9])"
            + escaped
            + r"(?![A-Za-z0-9])",
            re.IGNORECASE
        )

    return re.compile(
        escaped,
        re.IGNORECASE
    )


PATTERNS = {
    category: [
        (
            weight,
            [
                compile_keyword(keyword)
                for keyword in words.split("|")
            ]
        )
        for weight, words in rules
    ]
    for category, rules in RULES.items()
}


def text_score(category, text):

    score = 0

    for weight, patterns in PATTERNS[category]:

        # 동일 주제의 유사 키워드는 한 번만 가산
        if any(pattern.search(text) for pattern in patterns):
            score += weight

    return score


def theme_score(category, themes):

    if not themes:
        return 0

    tokens = {
        token.strip().split(",")[0].upper()
        for token in themes.split(";")
        if token.strip()
    }

    matches = 0

    for prefix in THEME_RULES[category]:
        if any(
            token == prefix
            or token.startswith(prefix + "_")
            for token in tokens
        ):
            matches += 1

    # 메타데이터가 제목을 과도하게 압도하지 않도록 제한
    return min(matches * 5, 9)


def classify_category(
    title: str,
    summary: str = "",
    themes: str = ""
) -> str:

    title = title or ""
    summary = summary or ""
    themes = themes or ""

    scores = {}

    for category in RULES:

        title_points = text_score(category, title)

        summary_points = min(
            text_score(category, summary),
            10
        )

        metadata_points = theme_score(
            category,
            themes
        )

        total = (
            title_points * 4
            + summary_points
            + metadata_points
        )

        scores[category] = (
            total,
            title_points,
            summary_points
        )

    ranked = sorted(
        scores,
        key=scores.get,
        reverse=True
    )

    best = ranked[0]

    # 근거가 부족할 경우 억지로 분류하지 않음
    if scores[best][0] < 5:
        return "other"

    # 서로 다른 카테고리의 점수가 완전히 같다면 기타
    if scores[best] == scores[ranked[1]]:
        return "other"

    return best


def backfill_categories(
    batch_size=500,
    reclassify=False
):

    from db import connect

    counts = Counter()
    last_id = None

    with connect() as db:

        while True:

            clauses = []
            params = []

            if not reclassify:
                clauses.append(
                    "(category IS NULL OR btrim(category) = '')"
                )

            if last_id is not None:
                clauses.append("id > %s")
                params.append(last_id)

            where = (
                " WHERE " + " AND ".join(clauses)
                if clauses else ""
            )

            with db.transaction():

                articles = db.execute(
                    """
                    SELECT id, title, summary, gdelt_themes
                    FROM newsmap_app.news_articles
                    """
                    + where
                    + " ORDER BY id LIMIT %s",
                    (*params, batch_size)
                ).fetchall()

                if not articles:
                    break

                updates = []

                for article in articles:

                    category = classify_category(
                        article["title"],
                        article["summary"] or "",
                        article["gdelt_themes"] or ""
                    )

                    counts[category] += 1

                    updates.append(
                        (category, article["id"])
                    )

                with db.cursor() as cursor:
                    cursor.executemany(
                        """
                        UPDATE newsmap_app.news_articles
                        SET category = %s
                        WHERE id = %s
                        """,
                        updates
                    )

                last_id = articles[-1]["id"]

            print(
                f"Classified: {sum(counts.values())}"
            )

    return dict(counts)


if __name__ == "__main__":

    parser = argparse.ArgumentParser()

    parser.add_argument(
        "--reclassify",
        action="store_true"
    )

    args = parser.parse_args()

    result = backfill_categories(
        reclassify=args.reclassify
    )

    print("\n===== Category Result =====")

    for category, count in result.items():
        print(
            f"{CATEGORY_NAMES[category]}: {count}"
        )

    print(f"Total: {sum(result.values())}")