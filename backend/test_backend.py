import os
import secrets

from uuid import uuid4
from urllib.parse import urlparse, unquote
from datetime import datetime, timezone
from email.utils import format_datetime
from unittest.mock import patch


def run_tests():
    test_url = os.getenv("NEWSMAP_TEST_DATABASE_URL", "")

    if not test_url or not unquote(
        urlparse(test_url).path
    ).endswith("_test"):
        raise SystemExit(
            "별도의 _test 데이터베이스를 설정하세요."
        )

    os.environ["DATABASE_URL"] = test_url
    os.environ["JWT_SECRET"] = secrets.token_hex(32)
    os.environ["NEWS_POLL_SECONDS"] = "0"

    from fastapi.testclient import TestClient
    from main import app
    from db import connect
    from news import collect_news

    suffix = uuid4().hex[:10]
    email = f"test-{suffix}@example.com"
    password = secrets.token_hex(4)
    url = f"https://example.com/{suffix}"

    with TestClient(app) as client:

        assert client.get("/").status_code == 200

        signup = client.post("/api/auth/signup", json={
            "email": email,
            "nickname": "Tester",
            "password": password
        })

        assert signup.status_code == 201
        assert client.post("/api/auth/signup", json={
            "email": f"short-{suffix}@example.com",
            "nickname": "Short",
            "password": "1234567"
        }).status_code == 422

        login = client.post("/api/auth/login", json={
            "email": email,
            "password": password
        })

        assert login.status_code == 200

        headers = {
            "Authorization": "Bearer " + login.json()["access_token"]
        }

        assert client.get(
            "/api/auth/me", headers=headers
        ).status_code == 200

        # Google 인증 결과를 모킹하여 DB 계정 생성 및 연결 흐름을 검사한다.
        google_email = f"google-{suffix}@example.com"
        google_sub = f"google-test-{suffix}"
        with patch("routers.auth.google_identity",
                   return_value=(google_sub, google_email, "Google Tester")):
            google = client.post("/api/auth/google", json={"id_token": "mock"})
            assert google.status_code == 200
            google_user = google.json()["user"]
            repeat = client.post("/api/auth/google", json={"id_token": "mock"})
            assert repeat.json()["user"]["id"] == google_user["id"]
            google_headers = {"Authorization": "Bearer " + google.json()["access_token"]}
            assert client.get("/api/auth/me", headers=google_headers).status_code == 200
            assert client.post("/api/auth/login", json={
                "email": google_email, "password": password
            }).status_code == 401

        with patch("routers.auth.google_identity",
                   return_value=(f"link-{suffix}", email, "Tester")):
            assert client.post("/api/auth/google", json={"id_token": "mock"}).status_code == 409
            assert client.post("/api/auth/google/link", json={"id_token": "mock"}).status_code == 401
            linked = client.post("/api/auth/google/link", json={"id_token": "mock"}, headers=headers)
            assert linked.status_code == 200
            linked_login = client.post("/api/auth/google", json={"id_token": "mock"})
            assert linked_login.json()["user"]["id"] == login.json()["user"]["id"]

        feed = f"""
        <rss>
          <channel>
            <title>Test News</title>
            <item>
              <title>France and Germany hold talks</title>
              <link>{url}</link>
              <pubDate>{format_datetime(datetime.now(timezone.utc))}</pubDate>
            </item>
          </channel>
        </rss>
        """.encode()

        with connect() as conn:
            conn.execute(
                "DELETE FROM newsmap_app.news_crawl_state"
            )

        with patch("news.NEWS_RSS_URLS", ["https://example.com/rss"]):
            with patch("news.fetch_feed", return_value=feed):
                assert collect_news()["inserted"] == 1

        response = client.get("/api/news?country_code=FR")
        assert response.status_code == 200

        article = next(
            item for item in response.json()["items"]
            if item["url"] == url
        )

        assert len(article["locations"]) == 2

        article_id = article["id"]

        assert client.get(
            f"/api/news/{article_id}"
        ).status_code == 200

        assert client.get("/api/bookmarks").status_code == 401

        assert client.post(
            f"/api/bookmarks/{article_id}",
            headers=headers
        ).status_code == 200

        bookmarks = client.get(
            "/api/bookmarks", headers=headers
        ).json()

        assert any(
            item["id"] == article_id
            for item in bookmarks["items"]
        )

        assert client.delete(
            f"/api/bookmarks/{article_id}",
            headers=headers
        ).status_code == 204

    print("All integration checks passed.")


if __name__ == "__main__":
    run_tests() 