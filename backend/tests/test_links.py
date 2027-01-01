import unittest

from fastapi.testclient import TestClient

from app.main import app

client = TestClient(app)


def links(**params):
    """나라의 짝과 사건 수만 꺼낸다."""
    response = client.get("/api/links", params=params)
    assert response.status_code == 200, response.text
    items = response.json()["data"]["items"]
    return [(*(place["id"] for place in item["places"]), item["story_count"]) for item in items]


class LinksTest(unittest.TestCase):
    def test_every_pair_in_a_story(self):
        # 사건 14는 일본·미국·한국, 사건 19는 중국·미국에 걸쳐 있다.
        self.assertEqual(
            links(), [("CN", "US", 1), ("JP", "KR", 1), ("JP", "US", 1), ("KR", "US", 1)]
        )

    def test_category(self):
        self.assertEqual(links(category="politics"), [("CN", "US", 1)])
        self.assertEqual(links(category="sports"), [])

    def test_old_day_is_rejected(self):
        response = client.get("/api/links", params={"date": "2020-01-01"})
        self.assertEqual(response.json()["error"]["code"], "INVALID_DATE_RANGE")
