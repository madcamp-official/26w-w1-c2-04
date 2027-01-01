import datetime as dt
import unittest

from fastapi.testclient import TestClient

from app.main import app
from app.routes import KST

client = TestClient(app)
YESTERDAY = str(dt.datetime.now(KST).date() - dt.timedelta(days=1))
OLD_DAY = str(dt.datetime.now(KST).date() - dt.timedelta(days=6))


def get(path, **params):
    response = client.get(path, params=params)
    assert response.status_code == 200, response.text
    return response.json()["data"]


def error(path, **params):
    response = client.get(path, params=params)
    return response.status_code, response.json()["error"]["code"]


def ids(data):
    return [item["id"] for item in data["items"]]


class PlaceStoriesTest(unittest.TestCase):
    def test_list_matches_every_circle_on_the_map(self):
        for level in ("country", "sido", "sigungu"):
            for circle in get("/api/map", level=level)["places"]:
                data = get(f"/api/places/{circle['id']}/stories", map_level=level)
                self.assertEqual(data["total_count"], circle["story_count"], circle["id"])
                self.assertEqual(len(data["items"]), circle["story_count"])
                self.assertEqual(data["items"][0]["id"], circle["top_story"]["id"])

    def test_map_level_changes_what_busan_means(self):
        self.assertEqual(set(ids(get("/api/places/KR-26/stories", map_level="sido"))), {"1", "2", "3"})
        self.assertEqual(ids(get("/api/places/KR-26/stories", map_level="sigungu")), ["3"])
        self.assertEqual(set(ids(get("/api/places/KR-26/stories"))), {"1", "2", "3"})
        self.assertEqual(ids(get("/api/places/KR-26/stories", map_level="country")), [])

    def test_contract_fields(self):
        data = get("/api/places/KR-26/stories", map_level="sigungu")
        self.assertEqual(set(data), {"place", "map_level", "date", "from", "to", "total_count", "items", "page"})
        self.assertEqual(set(data["place"]), {"id", "name", "level", "country_code", "lat", "lng"})
        self.assertEqual(
            set(data["items"][0]),
            {"id", "title", "place_status", "place", "article_count", "outlet_count",
             "first_seen_at", "last_seen_at"},
        )
        self.assertEqual(data["page"], {"limit": 20, "next_cursor": None, "has_more": False})

    def test_place_without_news_is_empty_and_unknown_place_is_404(self):
        self.assertEqual(get("/api/places/KR-27/stories")["items"], [])
        self.assertEqual(error("/api/places/KR-99/stories"), (404, "NOT_FOUND"))


class PaginationTest(unittest.TestCase):
    def test_pages_cover_everything_once_in_order(self):
        path = "/api/places/KR/stories"
        whole = get(path, date=YESTERDAY)
        times = [item["last_seen_at"] for item in whole["items"]]
        self.assertEqual(times, sorted(times, reverse=True))
        seen, cursor = [], None
        while True:
            data = get(path, date=YESTERDAY, limit=3, **({"cursor": cursor} if cursor else {}))
            seen += ids(data)
            cursor = data["page"]["next_cursor"]
            self.assertEqual(data["page"]["has_more"], cursor is not None)
            if not cursor:
                break
        self.assertEqual(seen, ids(whole))
        self.assertGreater(len(seen), 3)

    def test_bad_cursor(self):
        path = "/api/places/KR/stories"
        cursor = get(path, date=YESTERDAY, limit=1)["page"]["next_cursor"]
        self.assertEqual(error(path, cursor="엉터리"), (400, "INVALID_CURSOR"))
        self.assertEqual(error(path, cursor="bnVsbA"), (400, "INVALID_CURSOR"))
        # 조건(날짜, 단계)이 달라지면 이전 커서를 쓸 수 없다.
        self.assertEqual(error(path, cursor=cursor), (400, "INVALID_CURSOR"))
        self.assertEqual(
            error(path, date=YESTERDAY, map_level="country", cursor=cursor), (400, "INVALID_CURSOR")
        )
        self.assertEqual(error(path, limit=51), (422, "INVALID_INPUT"))


class StoryTest(unittest.TestCase):
    def test_detail(self):
        data = get("/api/stories/1")
        self.assertEqual(data["story"]["article_count"], len(data["articles"]))
        self.assertEqual(data["articles"][0]["seen_at"], data["story"]["last_seen_at"])
        self.assertEqual(data["articles"][0]["place"]["id"], "KR-26350")
        first = get("/api/stories/1", limit=2)
        rest = get("/api/stories/1", limit=2, cursor=first["page"]["next_cursor"])
        self.assertEqual(
            [a["id"] for a in first["articles"] + rest["articles"]], [a["id"] for a in data["articles"]]
        )

    def test_story_without_news_on_that_day_is_empty(self):
        data = get("/api/stories/1", date=OLD_DAY)
        self.assertEqual((data["articles"], data["story"]["last_seen_at"]), ([], None))

    def test_countries_start_with_the_story_place(self):
        def countries(story_id):
            return [place["id"] for place in get(f"/api/stories/{story_id}/countries")["items"]]

        self.assertEqual(countries(14), ["US", "JP", "KR"])
        self.assertEqual(countries(19), ["CN", "US"])  # 대표 장소가 없는 사건
        self.assertEqual(countries(1), ["KR"])
        self.assertEqual(error("/api/stories/999/countries"), (404, "NOT_FOUND"))

    def test_errors(self):
        self.assertEqual(error("/api/stories/999"), (404, "NOT_FOUND"))
        self.assertEqual(error("/api/stories/abc"), (422, "INVALID_INPUT"))

    def test_unplaced(self):
        self.assertEqual(set(ids(get("/api/stories/unplaced"))), {"19", "20"})
        held = get("/api/stories/unplaced", status="hold")
        self.assertEqual((ids(held), held["status"], held["items"][0]["place"]), (["20"], "hold", None))
        self.assertEqual(error("/api/stories/unplaced", status="located"), (422, "INVALID_INPUT"))


class SearchTest(unittest.TestCase):
    def test_finds_by_any_article_title(self):
        data = get("/api/search", q="  해운대 ")
        self.assertEqual((data["q"], data["total_count"]), ("해운대", 2))
        # "[현장]"은 두 번째 기사 제목에만 있다.
        item = next(i for i in get("/api/search", q="[현장] 해운대 해맞이")["items"])
        self.assertEqual((item["story"]["id"], item["matched_title"]), ("1", "[현장] 해운대 해맞이 행사에 인파"))

    def test_percent_is_a_plain_letter_and_short_words_are_rejected(self):
        self.assertEqual(get("/api/search", q="%%")["items"], [])
        self.assertEqual(error("/api/search", q=" 가 "), (422, "INVALID_INPUT"))
        self.assertEqual(error("/api/search"), (422, "INVALID_INPUT"))


if __name__ == "__main__":
    unittest.main()
