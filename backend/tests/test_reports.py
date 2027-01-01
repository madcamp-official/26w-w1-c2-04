import unittest
from unittest.mock import patch

from fastapi.testclient import TestClient

from routers import reports
from .fake_reports import ReportsDb
from app.main import app

client = TestClient(app)


def search(q, **params):
    response = client.get("/api/places", params={"q": q, **params})
    assert response.status_code == 200, response.text
    return response.json()["data"]["items"]


class PlaceSearchTest(unittest.TestCase):
    def test_same_names_are_told_apart(self):
        items = [i for i in search("중구") if i["place"]["name"] == "중구"]
        names = {i["display_name"] for i in items}
        self.assertEqual(len(items), 5)
        self.assertLessEqual({"대한민국 부산광역시 중구", "대한민국 울산광역시 중구"}, names)
        self.assertTrue(all(i["matched_alias"] is None for i in items))

    def test_order_is_exact_then_prefix_then_partial(self):
        names = [i["place"]["name"] for i in search("산", limit=50)]
        self.assertLess(names.index("산청군"), names.index("부산"))
        self.assertEqual(search("부산")[0]["place"]["id"], "KR-26")

    def test_alias(self):
        item = search("한국")[0]
        self.assertEqual((item["place"]["id"], item["matched_alias"]), ("KR", "한국"))
        self.assertEqual(search("부산 중구")[0]["place"]["id"], "KR-26110")

    def test_limits(self):
        self.assertEqual(len(search("구", limit=3)), 3)
        self.assertEqual(search("없는곳이름"), [])
        for params in ({"q": "  "}, {"q": "가" * 51}, {}, {"q": "부산", "limit": 0}):
            self.assertEqual(client.get("/api/places", params=params).status_code, 422)


class ReportTest(unittest.TestCase):
    def setUp(self):
        reports._attempts.clear()
        self.db = ReportsDb()
        app.dependency_overrides[reports.get_db] = lambda: self.db
        article = client.get("/api/stories/3").json()["data"]["articles"][0]
        self.body = {
            "article_id": article["id"],
            "reason_type": "wrong_region",
            "reason": " 중구 쪽입니다. ",
            "suggested_place_id": "KR-26110",
        }

    def tearDown(self):
        app.dependency_overrides.pop(reports.get_db, None)

    def test_only_database_report_route_is_registered(self):
        from app.routes import router as map_router
        routes = [route for route in reports.router.routes if getattr(route, 'path', '') == '/api/reports']
        self.assertEqual(len(routes), 1)
        self.assertIs(routes[0].endpoint, reports.create_report)
        self.assertFalse(any(getattr(route, 'path', '') == '/api/reports' for route in map_router.routes))
        schema = client.get('/openapi.json').json()['paths']['/api/reports']['post']['requestBody']
        self.assertEqual(schema['content']['application/json']['schema']['$ref'], '#/components/schemas/ReportInput')

    def post(self, headers=None, **changes):
        response = client.post("/api/reports", json=self.body | changes, headers=headers)
        body = response.json()
        return response.status_code, body["data"] or body["error"]["code"]

    def test_accepts(self):
        status, data = self.post()
        self.assertEqual((status, data["status"], set(data)), (201, "open", {"id", "status", "created_at"}))
        self.assertEqual(self.post(suggested_place_id=None)[0], 201)
        self.assertEqual(len(self.db.rows), 2)
        self.assertEqual(self.db.rows[0]['reason'], '중구 쪽입니다.')

    def test_rejects(self):
        missing = "00000000-0000-0000-0000-000000000000"
        self.assertEqual(self.post(article_id=missing), (404, "NOT_FOUND"))
        self.assertEqual(self.post(suggested_place_id="KR-99"), (404, "NOT_FOUND"))
        for bad in ({"article_id": "3"}, {"reason": "  "}, {"reason": "가" * 501}, {"reason_type": "wrong_place"}):
            self.assertEqual(self.post(**bad), (422, "INVALID_INPUT"))

    def test_sixth_report_in_a_minute_is_blocked_per_address(self):
        one, two = {"CF-Connecting-IP": "192.0.2.1"}, {"CF-Connecting-IP": "192.0.2.2"}
        with patch('routers.reports.time.monotonic', return_value=1000):
            self.assertEqual([self.post(one)[0] for _ in range(5)], [201] * 5)
            self.assertEqual(self.post(one), (429, "TOO_MANY_REPORTS"))
            # 직접 요청에서 전달 헤더만 바꿔 횟수 제한을 우회할 수 없다.
            self.assertEqual(self.post(two), (429, "TOO_MANY_REPORTS"))
        with patch('routers.reports.time.monotonic', return_value=1061):
            self.assertEqual(self.post(one)[0], 201)


if __name__ == "__main__":
    unittest.main()
