import datetime as dt
import unittest
from unittest.mock import patch

import psycopg
from fastapi.testclient import TestClient

from app.main import app
from app.routes import KST, resolve_day

client = TestClient(app)


def today():
    return dt.datetime.now(KST).date()


def places(level, date=None):
    params = {"level": level} | ({"date": str(date)} if date else {})
    response = client.get("/api/map", params=params)
    assert response.status_code == 200, response.text
    return {p["id"]: p for p in response.json()["data"]["places"]}


class MapTest(unittest.TestCase):
    def test_every_level_counts_each_placed_story_once(self):
        for level in ("country", "sido", "sigungu"):
            self.assertEqual(sum(p["story_count"] for p in places(level).values()), 18)

    def test_country_merges_korea(self):
        result = places("country")
        self.assertEqual(result["KR"]["story_count"], 10)
        self.assertFalse(result["KR"]["is_fallback"])
        self.assertEqual({p["place_level"] for p in result.values()}, {"country"})

    def test_sido_includes_sigungu_stories(self):
        result = places("sido")
        self.assertEqual(result["KR-26"]["story_count"], 3)
        self.assertEqual(result["JP"]["story_count"], 2)
        self.assertFalse(result["JP"]["is_fallback"])
        self.assertTrue(result["KR"]["is_fallback"])

    def test_sigungu_keeps_broad_places_and_splits_cities(self):
        result = places("sigungu")
        self.assertEqual(result["KR-26350"]["story_count"], 2)
        self.assertEqual(result["KR-26350"]["top_story"]["id"], "1")
        self.assertEqual(result["KR-26"]["story_count"], 1)
        self.assertTrue(result["KR-26"]["is_fallback"])
        self.assertTrue(result["JP"]["is_fallback"])
        self.assertFalse(result["JP-TOKYO"]["is_fallback"])
        self.assertIn("JP-TOKYO", result)

    def test_response_uses_contract_names(self):
        body = client.get("/api/map").json()
        self.assertEqual((set(body), body["success"], body["error"]), ({"success", "data", "error"}, True, None))
        self.assertEqual(
            set(body["data"]),
            {"level", "date", "from", "to", "last_updated_at", "coverage_status", "places"},
        )
        self.assertEqual(
            set(body["data"]["places"][0]),
            {"id", "name", "lat", "lng", "place_level", "is_fallback",
             "story_count", "article_count", "top_story"},
        )
        self.assertEqual(body["data"]["level"], "country")
        self.assertTrue(body["data"]["from"].endswith("T15:00:00Z"))

    def test_day_is_korean_midnight_to_midnight(self):
        now = dt.datetime(2026, 12, 31, 15, 30, tzinfo=dt.UTC)  # 한국은 이미 1월 1일
        day, period = resolve_day(None, now)
        self.assertEqual(day, dt.date(2027, 1, 1))
        self.assertEqual(period.start, dt.datetime(2026, 12, 31, 15, tzinfo=dt.UTC))
        self.assertEqual(period.end - period.start, dt.timedelta(days=1))

    def test_other_dates(self):
        yesterday = today() - dt.timedelta(days=1)
        count = sum(p["story_count"] for p in places("sido", yesterday).values())
        self.assertTrue(0 < count < 18)
        oldest = today() - dt.timedelta(days=29)
        data = client.get("/api/map", params={"date": str(oldest)}).json()["data"]
        self.assertEqual((data["places"], data["coverage_status"]), ([], "pending"))

    def test_dates(self):
        data = client.get("/api/dates").json()["data"]
        dates = data["dates"]
        self.assertEqual(len(dates), 30)
        self.assertEqual(dates[0]["date"], data["available_from"])
        self.assertEqual(dates[-1]["date"], data["available_to"])
        self.assertEqual(data["available_to"], str(today()))
        # 지도에 없는 장소 미확정 사건 2개까지 20개
        self.assertEqual((dates[-1]["story_count"], dates[-1]["coverage_status"]), (20, "partial"))
        self.assertEqual((dates[0]["story_count"], dates[0]["coverage_status"]), (0, "pending"))

    def check_error(self, status, code, params):
        response = client.get("/api/map", params=params)
        self.assertEqual(response.status_code, status)
        body = response.json()
        self.assertEqual((body["success"], body["data"], body["error"]["code"]), (False, None, code))

    def test_errors(self):
        self.check_error(422, "INVALID_INPUT", {"level": "city"})
        self.check_error(422, "INVALID_INPUT", {"date": "2027-13-01"})
        self.check_error(400, "INVALID_DATE_RANGE", {"date": str(today() + dt.timedelta(days=1))})
        self.check_error(400, "INVALID_DATE_RANGE", {"date": str(today() - dt.timedelta(days=30))})
        response = client.get("/api/nothing")
        self.assertEqual((response.status_code, response.json()["error"]["code"]), (404, "NOT_FOUND"))

    def test_database_down(self):
        with patch("app.repository.queries.load_stories", side_effect=psycopg.OperationalError):
            self.check_error(503, "SERVICE_UNAVAILABLE", {})


if __name__ == "__main__":
    unittest.main()
