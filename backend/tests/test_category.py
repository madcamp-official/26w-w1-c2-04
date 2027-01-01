import unittest
from typing import get_args

from fastapi.testclient import TestClient

from app.main import app
from app.schemas import Category
from news_categories import CATEGORY_NAMES

client = TestClient(app)


def get(path, **params):
    response = client.get(path, params=params)
    assert response.status_code == 200, response.text
    return response.json()["data"]


class CategoryTest(unittest.TestCase):
    def test_names_match_the_collector(self):
        self.assertEqual(set(get_args(Category)), set(CATEGORY_NAMES))

    def test_categories_add_up_to_the_whole_map(self):
        def count(**params):
            return sum(place["story_count"] for place in get("/api/map", **params)["places"])

        counts = [count(category=category) for category in get_args(Category)]
        self.assertEqual(sum(counts), count())
        self.assertLess(max(counts), count())

    def test_list_matches_every_circle(self):
        for category in get_args(Category):
            for level in ("country", "sido", "sigungu"):
                for circle in get("/api/map", level=level, category=category)["places"]:
                    data = get(
                        f"/api/places/{circle['id']}/stories", map_level=level, category=category
                    )
                    self.assertEqual(data["total_count"], circle["story_count"], circle["id"])

    def test_search_and_unplaced(self):
        found = get("/api/search", q="커피", category="economy")
        self.assertEqual([item["story"]["id"] for item in found["items"]], ["18"])
        unplaced = get("/api/stories/unplaced", category="politics")
        self.assertEqual([item["id"] for item in unplaced["items"]], ["19"])

    def test_cursor_of_another_category_is_rejected(self):
        page = get("/api/places/KR/stories", category="culture", limit=1)["page"]
        response = client.get(
            "/api/places/KR/stories",
            params={"category": "society", "limit": 1, "cursor": page["next_cursor"]},
        )
        self.assertEqual(response.json()["error"]["code"], "INVALID_CURSOR")

    def test_unknown_category_is_422(self):
        response = client.get("/api/map", params={"category": "weather"})
        self.assertEqual(response.status_code, 422)
