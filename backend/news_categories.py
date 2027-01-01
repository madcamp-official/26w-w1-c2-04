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

RULES = {
    "politics": [
        (8, "선거|대선|총선|투표|국회|탄핵|법안|정당|여당|야당|외교|정상회담|휴전|국방|전쟁|안보|election|parliament|senate|war|ceasefire|diplomacy|summit"),
        (1, "대통령|장관|총리|정부|president|minister|government")
    ],
    "economy": [
        (9, "관세|금리|물가|인플레이션|주가|증시|환율|수출|무역|영업이익|매출|tariff|inflation|interest rate|stock market|exports|trade|revenue"),
        (6, "경제|일자리|실업|고용|금융|은행|부동산|분양|아파트값|증권|보험|반등|경기침체|소비|economy|banking|employment|real estate"),
        (2, "기업|투자|시장|산업|company|investment|market")
    ],
    "society": [
        (8, "화재|교통사고|추돌|기름유출|방제작업|폭우|폭설|한파|지진|태풍|재난|침수|폭염|범죄|체포|수사|구속|재판|폭행|사망|부상|fire|accident|flood|earthquake|crime|arrest|trial"),
        (6, "의료|감염|병원|복지|교육|학교|보건|의사|환경오염|기후변화|시위|파업|교통|도로|주민센터|도서관|폐기물|보이스피싱|hospital|healthcare|school|education|protest|pollution|strike"),
        (2, "시민|주민|경찰|학생|개관|안전|citizens|police|students")
    ],
    "culture": [
        (8, "영화제|영화|드라마|공연|콘서트|음악|전시회|미술관|박물관|예술|문학|문화유산|축제|관광|박스오피스|뮤지컬|웹툰|film|movie|concert|music|exhibition|museum|festival|tourism"),
        (2, "배우|가수|문화|연예|actor|actress|singer")
    ],
    "science_tech": [
        (9, "인공지능|생성형 AI|AI|LLM|반도체|양자컴퓨터|우주탐사|위성|로봇|해킹|사이버보안|소프트웨어|스마트폰|신약개발|자율주행|artificial intelligence|semiconductor|robotics|cybersecurity|satellite|software"),
        (6, "과학|신기술|기술개발|바이오|데이터센터|디지털전환|science|technology"),
        (1, "연구|개발|데이터|research|development")
    ],
    "sports": [
        (8, "월드컵|올림픽|축구|야구|농구|배구|테니스|골프|격투기|프로야구|리그|메달|결승전|득점|챔피언십|world cup|olympics|football|soccer|baseball|basketball|tennis|league|championship"),
        (2, "선수|우승|대표팀|athlete")
    ]
}

THEMES = {
    "politics": (
        "ELECTION", "LEGISLATION", "ARMEDCONFLICT",
        "TAX_POLITICAL_PARTY", "USPEC_POLITICS_GENERAL1"
    ),
    "economy": (
        "ECON", "EPU_ECONOMY", "TAX_ECON",
        "WB_698_TRADE", "WB_2670_JOBS"
    ),
    "society": (
        "NATURAL_DISASTER", "MANMADE_DISASTER",
        "GENERAL_HEALTH", "MEDICAL", "EDUCATION",
        "SOC_GENERALCRIME", "UNGP_HEALTHCARE",
        "UNGP_CRIME_VIOLENCE"
    ),
    "culture": (
        "CULTURE", "TAX_FNCACT_ACTOR",
        "TAX_FNCACT_ARTIST", "TAX_FNCACT_SINGER",
        "TAX_FNCACT_FILMMAKER"
    ),
    "science_tech": (
        "SCIENCE", "CYBER_ATTACK",
        "WB_133_INFORMATION_AND_COMMUNICATION_TECHNOLOGIES"
    ),
    "sports": (
        "SPORT", "SPORTS", "TAX_FNCACT_ATHLETE",
        "TAX_FNCACT_FOOTBALLER", "TAX_FNCACT_SPORTSMAN"
    )
}


def compile_keyword(keyword):

    if keyword.isascii():
        return re.compile(
            r"(?<![a-z0-9])"
            + re.escape(keyword)
            + r"(?![a-z0-9])",
            re.I
        )

    return re.compile(re.escape(keyword), re.I)


PATTERNS = {
    category: [
        (
            weight,
            [compile_keyword(k) for k in words.split("|")]
        )
        for weight, words in groups
    ]
    for category, groups in RULES.items()
}


def classify_category(title, summary="", themes=""):

    tokens = {
        t.split(",")[0].strip().upper()
        for t in (themes or "").split(";")
        if t.strip()
    }

    scores = {}

    for category, groups in PATTERNS.items():

        title_score = sum(
            w for w, patterns in groups
            if any(p.search(title or "") for p in patterns)
        )

        summary_score = sum(
            w for w, patterns in groups
            if any(p.search(summary or "") for p in patterns)
        )

        theme_score = sum(
            any(
                token == prefix
                or token.startswith(prefix + "_")
                for token in tokens
            )
            for prefix in THEMES[category]
        )

        scores[category] = (
            4 * title_score
            + min(summary_score, 12)
            + min(5 * theme_score, 10),
            title_score,
            summary_score
        )

    ranked = sorted(
        scores,
        key=scores.get,
        reverse=True
    )

    if (
        scores[ranked[0]][0] >= 5
        and scores[ranked[0]] != scores[ranked[1]]
    ):
        return ranked[0]

    return "other"


def backfill_categories(batch_size=500, reclassify=False):

    from db import connect

    counts = Counter()
    last = None

    with connect() as db:

        while True:

            clauses = ["source_language = 'kor'"]
            params = []

            if not reclassify:
                clauses.append(
                    "(category IS NULL OR btrim(category) = '')"
                )

            if last is not None:
                clauses.append("id > %s")
                params.append(last)

            rows = db.execute(
                """
                SELECT id, title, summary, gdelt_themes
                FROM newsmap_app.news_articles
                WHERE
                """
                + " AND ".join(clauses)
                + " ORDER BY id LIMIT %s",
                (*params, batch_size)
            ).fetchall()

            if not rows:
                break

            values = []

            for article in rows:

                category = classify_category(
                    article["title"],
                    article["summary"],
                    article["gdelt_themes"]
                )

                counts[category] += 1
                values.append((category, article["id"]))

            with db.transaction(), db.cursor() as cursor:

                cursor.executemany("""
                    UPDATE newsmap_app.news_articles
                    SET category = %s
                    WHERE id = %s
                """, values)

            last = rows[-1]["id"]

    return dict(counts)


if __name__ == "__main__":

    import argparse

    parser = argparse.ArgumentParser()
    parser.add_argument("--reclassify", action="store_true")

    print(
        backfill_categories(
            reclassify=parser.parse_args().reclassify
        )
    )