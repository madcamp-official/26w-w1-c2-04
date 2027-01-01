import unittest

from news_categories import classify_category


class CategoryTests(unittest.TestCase):

    def test_politics(self):
        self.assertEqual(
            classify_category("대통령, 국회 연설"),
            "politics"
        )

    def test_economy(self):
        self.assertEqual(
            classify_category("미국 금리 인하와 주가 상승"),
            "economy"
        )

    def test_society(self):
        self.assertEqual(
            classify_category("대전 화재 사고 발생"),
            "society"
        )

    def test_culture(self):
        self.assertEqual(
            classify_category("부산 국제 영화 축제 개최"),
            "culture"
        )

    def test_science_tech(self):
        self.assertEqual(
            classify_category("AI 반도체 기술 개발"),
            "science_tech"
        )

    def test_sports(self):
        self.assertEqual(
            classify_category("한국 축구 대표팀 우승"),
            "sports"
        )

    def test_english(self):
        self.assertEqual(
            classify_category("Football team wins championship"),
            "sports"
        )

    def test_unknown(self):
        self.assertEqual(
            classify_category("새로운 소식"),
            "other"
        )

    def test_word_boundary(self):
        self.assertEqual(
            classify_category("Rain tomorrow"),
            "other"
        )


if __name__ == "__main__":
    unittest.main()