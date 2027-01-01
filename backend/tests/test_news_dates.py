"""지도와 기사 조회의 날짜 범위·수집 시각 기준이 달라지지 않도록 확인한다."""
import unittest
from datetime import date, datetime, timedelta, timezone
from unittest.mock import patch

from fastapi import HTTPException
from app.routes import resolve_day
from app.errors import ApiError
from app.queries import SEEN_AT
from news_dates import day_range, KST
from routers.news import ARTICLE_DATE, date_filter


class NewsDateTest(unittest.TestCase):
    def test_queries_share_the_same_timestamp(self):
        self.assertEqual(ARTICLE_DATE, SEEN_AT)
        self.assertNotIn('published_at', ARTICLE_DATE)
        self.assertIn('LEAST(a.observed_at, a.collected_at)', ARTICLE_DATE)

    def test_midnight_and_each_of_the_seven_days(self):
        for now in (datetime(2027, 1, 1, 14, 59, 59, tzinfo=timezone.utc),
                    datetime(2027, 1, 1, 15, 0, tzinfo=timezone.utc)):
            today = now.astimezone(KST).date()
            with patch('routers.news.datetime') as clock:
                clock.now.return_value = now
                for offset in range(7):
                    day = today - timedelta(days=offset)
                    _, period = resolve_day(day, now)
                    self.assertEqual(date_filter(day), (period.start, period.end))
                    self.assertEqual(period.start.astimezone(KST).hour, 0)
                    self.assertEqual(period.end - period.start, timedelta(days=1))
                _, period = resolve_day(None, now)
                self.assertEqual(date_filter(None), (period.start, period.end))
                for day in (today + timedelta(days=1), today - timedelta(days=7)):
                    with self.assertRaises(ApiError): resolve_day(day, now)
                    with self.assertRaises(HTTPException): date_filter(day)

    def test_korean_midnight_is_previous_utc_day(self):
        _, start, end = day_range(date(2027, 1, 2), datetime(2027, 1, 2, tzinfo=KST))
        self.assertEqual(start, datetime(2027, 1, 1, 15, tzinfo=timezone.utc))
        self.assertEqual(end, datetime(2027, 1, 2, 15, tzinfo=timezone.utc))
