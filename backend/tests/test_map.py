import unittest

from fastapi.testclient import TestClient

from app.main import app

client = TestClient(app)


def places(level):
    response = client.get("/api/map", params={"level": level})
    assert response.status_code == 200, response.text
    return {p["id"]: p for p in response.json()["places"]}


class MapTest(unittest.TestCase):
    def test_every_level_counts_each_placed_story_once(self):
        for level in ("country", "sido", "sigungu"):
            self.assertEqual(sum(p["story_count"] for p in places(level).values()), 18)

    def test_country_merges_korea(self):
        result = places("country")
        self.assertEqual(result["KR"]["story_count"], 10)
        self.assertFalse(result["KR"]["is_broad"])
        self.assertEqual({p["place_level"] for p in result.values()}, {"country"})

    def test_sido_includes_sigungu_stories(self):
        result = places("sido")
        self.assertEqual(result["KR-26"]["story_count"], 3)
        self.assertEqual(result["JP"]["story_count"], 2)
        self.assertTrue(result["KR"]["is_broad"])

    def test_sigungu_keeps_broad_places_and_splits_cities(self):
        result = places("sigungu")
        self.assertEqual(result["KR-26350"]["story_count"], 2)
        self.assertEqual(result["KR-26350"]["top_story"]["id"], 1)
        self.assertEqual(result["KR-26"]["story_count"], 1)
        self.assertTrue(result["KR-26"]["is_broad"])
        self.assertFalse(result["JP"]["is_broad"])
        self.assertIn("JP-TOKYO", result)

    def test_response_uses_contract_names(self):
        body = client.get("/api/map?level=country").json()
        self.assertEqual(set(body), {"level", "from", "to", "last_updated_at", "places"})
        self.assertTrue(body["from"].endswith("+09:00"))

    def check_error(self, status, code, params):
        response = client.get("/api/map", params=params)
        self.assertEqual(response.status_code, status)
        self.assertEqual(response.json()["error"]["code"], code)

    def test_errors(self):
        day = "2027-01-01T00:00:00+09:00"
        self.check_error(422, "INVALID_INPUT", {"level": "city"})
        self.check_error(422, "INVALID_INPUT", {"level": "sido", "from": "2027-01-01T00:00:00", "to": day})
        self.check_error(400, "INVALID_RANGE", {"level": "sido", "from": day})
        self.check_error(400, "INVALID_RANGE", {"level": "sido", "from": day, "to": day})
        self.check_error(400, "INVALID_RANGE", {"level": "sido", "from": day, "to": "2027-01-09T00:00:00+09:00"})
        response = client.get("/api/nothing")
        self.assertEqual((response.status_code, response.json()["error"]["code"]), (404, "NOT_FOUND"))


if __name__ == "__main__":
    unittest.main()
