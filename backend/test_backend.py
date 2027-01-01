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

    from fastapi import FastAPI
    from fastapi.testclient import TestClient
    from db import connect, init_db
    from news import collect_news
    from routers import auth, bookmarks, news

    # 아직 app.main에 연결하지 않은 주소라서, 시험할 때만 따로 연결한다.
    init_db()
    app = FastAPI()
    for module in (auth, bookmarks, news):
        app.include_router(module.router)

    suffix = uuid4().hex[:10]
    email = f"test-{suffix}@example.com"
    password = secrets.token_hex(16)
    url = f"https://example.com/{suffix}"

    with TestClient(app) as client:

        signup = client.post("/api/auth/signup", json={
            "email": email,
            "nickname": "Tester",
            "password": password
        })

        assert signup.status_code == 201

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