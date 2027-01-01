import os
import unittest

os.environ["JWT_SECRET"] = (
    "unit-test-secret-key-at-least-32-bytes"
)

os.environ["DATABASE_URL"] = (
    "postgresql://unused:unused@localhost/unused_test"
)

os.environ["NEWS_POLL_SECONDS"] = "0"

from datetime import datetime, timedelta

from defusedxml.common import DefusedXmlException
from fastapi import HTTPException

from news_locations import locate_all
from news import parse_feed, article_url
from routers.news import date_filter, KST


class NewsTests(unittest.TestCase):

    def test_multiple_countries(self):

        locations = locate_all(
            "France and Germany hold talks"
        )

        self.assertEqual(
            {loc.country_code for loc in locations},
            {"FR", "DE"}
        )


    def test_city_priority(self):

        locations = locate_all("Tokyo, Japan")

        self.assertEqual(len(locations), 1)
        self.assertEqual(locations[0].id, "JP-TOKYO")


    def test_unknown_location(self):

        self.assertEqual(
            locate_all("No location mentioned"),
            []
        )


    def test_korea_region(self):

        locations = locate_all(
            "대전 유성구 신규 도서관 개관"
        )

        self.assertEqual(len(locations), 1)
        self.assertEqual(
            locations[0].admin1_code,
            "KR-30"
        )

        self.assertEqual(
            locations[0].country_code,
            "KR"
        )


    def test_multiple_korea_regions(self):

        locations = locate_all(
            "서울과 부산의 경제 교류 확대"
        )

        self.assertEqual(
            {loc.admin1_code for loc in locations},
            {"KR-11", "KR-26"}
        )


    def test_gyeonggi_region(self):

        locations = locate_all(
            "경기도 수원시 교통 정책 발표"
        )

        self.assertEqual(len(locations), 1)

        self.assertEqual(
            locations[0].admin1_code,
            "KR-41"
        )


    def test_foreign_region(self):

        locations = locate_all(
            "France announces new policy"
        )

        self.assertEqual(
            locations[0].country_code,
            "FR"
        )

        self.assertIsNone(
            locations[0].admin1_code
        )


    def test_url_validation(self):

        self.assertIsNone(
            article_url("javascript:alert(1)")
        )

        self.assertEqual(
            article_url(
                "https://example.com/news?utm_source=rss"
            ),
            "https://example.com/news"
        )


    def test_rss(self):

        xml = b"""
        <rss>
          <channel>
            <title>Test News</title>
            <item>
              <title>France and Germany hold talks</title>
              <link>https://example.com/news</link>
            </item>
          </channel>
        </rss>
        """

        articles, skipped = parse_feed(xml)

        self.assertEqual(len(articles), 1)
        self.assertEqual(skipped, 0)

        self.assertEqual(
            len(articles[0]["locations"]),
            2
        )


    def test_date_filter(self):

        today = datetime.now(KST).date()
        start, end = date_filter(today)

        self.assertEqual(
            end - start,
            timedelta(days=1)
        )

        with self.assertRaises(HTTPException):
            date_filter(today - timedelta(days=31))


    def test_xml_entities(self):

        xml = b"""
        <!DOCTYPE rss [<!ENTITY x "bad">]>
        <rss><channel><title>&x;</title></channel></rss>
        """

        with self.assertRaises(DefusedXmlException):
            parse_feed(xml)


if __name__ == "__main__":
    unittest.main()