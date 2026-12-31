"""Integration tests against a dedicated PostgreSQL database; never use production."""
import os
from urllib.parse import urlparse, unquote
from uuid import uuid4
from concurrent.futures import ThreadPoolExecutor
from datetime import timedelta
import secrets
from unittest.mock import patch

test_url = os.getenv("HISTORY_TEST_DATABASE_URL", "")
if not test_url or not unquote(urlparse(test_url).path).endswith("_test"):
    raise SystemExit("Set HISTORY_TEST_DATABASE_URL to a disposable database ending in _test.")
os.environ["DATABASE_URL"] = test_url
os.environ["JWT_SECRET"] = secrets.token_hex(32)
os.environ["NEWS_POLL_SECONDS"] = "0"

from fastapi.testclient import TestClient
from main import app
from db import connect
from security import verify_password, now

passed = 0
def check(condition, label):
    global passed
    assert condition, label
    passed += 1
    print("PASS:", label)

suffix = uuid4().hex[:12]
ea,eb,ec,ed = [f"{x}-{suffix}@example.com" for x in ("owner","member","outsider","friend")]
pw = "history-demo-12345"

with TestClient(app) as client:
    check(client.get("/").json()=={"status":"ok"}, "health endpoint")
    with connect() as conn:
        check(conn.execute("SELECT 1 AS ok").fetchone()["ok"] == 1, "PostgreSQL health")
    def signup(email, nickname):
        return client.post("/api/auth/signup", json={"email":email,"nickname":nickname,"password":pw})
    def login(email, password=pw):
        return client.post("/api/auth/login", json={"email":email,"password":password})
    def headers(email):
        response=login(email)
        assert response.status_code==200, response.text
        assert "password_hash" not in response.json()["user"]
        return {"Authorization":"Bearer "+response.json()["access_token"]}

    invalid = client.post("/api/auth/signup", json={"email":"bad-email","nickname":"Test","password":"secret"})
    check(invalid.status_code==422 and '"input"' not in invalid.text and '"secret"' not in invalid.text,
          "validation errors hide passwords")
    users=[signup(e,n) for e,n in zip((ea,eb,ec,ed),("Owner","Member","Outsider","Friend"))]
    a,b,c,d=users
    check(all(r.status_code==201 and "password_hash" not in r.json() for r in users), "signup")
    check(signup(ea.upper(),"Duplicate").status_code==409,"normalized unique email")
    check(login(ea,"wrong").status_code==401 and login("unknown@example.com").status_code==401,
          "invalid credentials")
    ha,hb,hc,hd=[headers(e) for e in (ea,eb,ec,ed)]
    check(client.get("/api/auth/me",headers=ha).json()["id"]==a.json()["id"],"profile")
    check(client.get("/api/maps").status_code==401,"anonymous access rejected")
    check(client.get("/api/maps",headers={"Authorization":"Bearer invalid"}).status_code==401,
          "invalid token rejected")
    m=client.post("/api/maps",headers=ha,json={"name":"세계사 탐험"})
    check(m.status_code==201 and m.json()["role"]=="owner" and m.json()["member_count"]==1,
          "map and owner membership")
    mid=m.json()["id"]
    check(client.get(f"/api/maps/{mid}",headers=hb).status_code==404,"outsider access rejected")
    inv=client.post(f"/api/maps/{mid}/invitations",headers=ha)
    check(inv.status_code==201 and len(inv.json()["code"])>=40,"secure invite creation")
    code=inv.json()["code"]
    listing=client.get(f"/api/maps/{mid}/invitations",headers=ha)
    check(any(r["id"]==inv.json()["id"] and r["status"]=="active" for r in listing.json())
          and code not in listing.text, "invite list hides raw codes")
    j=client.post("/api/maps/join",headers=hb,json={"code":code})
    check(j.status_code==200 and j.json()["role"]=="member" and j.json()["id"]==mid,
          "same shared map joined")
    check(client.get(f"/api/maps/{mid}",headers=hb).json()["member_count"]==2, "member list")
    check(any(r["id"]==mid for r in client.get("/api/maps",headers=hb).json()), "joined map listing")
    check(client.post("/api/maps/join",headers=hc,json={"code":code}).status_code==409,"single use")
    check(client.post(f"/api/maps/{mid}/invitations",headers=hb).status_code==403,"owner-only invite")
    check(client.get(f"/api/maps/{mid}",headers=hc).status_code==404,"outsider still rejected")
    other=client.post(f"/api/maps/{mid}/invitations",headers=ha).json()
    check(client.delete(f"/api/maps/{mid}/invitations/{other['id']}",headers=ha).status_code==204,
          "owner revokes")
    check(client.post("/api/maps/join",headers=hc,json={"code":other["code"]}).status_code==404,
          "revoked invite rejected")
    expired=client.post(f"/api/maps/{mid}/invitations",headers=ha).json()
    from uuid import UUID
    with connect() as conn:
        conn.execute(
            "UPDATE history_app.invitations SET created_at=%s,expires_at=%s WHERE id=%s",
            (now()-timedelta(days=2),now()-timedelta(days=1),UUID(expired["id"]))
        )
        stored=conn.execute("SELECT password_hash FROM history_app.users WHERE email=%s",(ea,)).fetchone()["password_hash"]
        invite_hash=conn.execute("SELECT code_hash FROM history_app.invitations WHERE id=%s",
                                 (UUID(inv.json()["id"]),)).fetchone()["code_hash"]
    check(client.post("/api/maps/join",headers=hc,json={"code":expired["code"]}).status_code==404,
          "expired invite rejected")
    check(pw not in stored and verify_password(pw, stored) and code!=invite_hash,
          "passwords and invitation codes hashed")
    # Test ingestion against real PostgreSQL, using deterministic RSS rather than live feeds.
    article_url = f"https://example.com/news/{suffix}"
    feed = f'''<rss><channel><title>Test News</title><item>
        <title>Tokyo opens a science museum</title><link>{article_url}</link>
        <pubDate>Thu, 31 Dec 2026 00:00:00 GMT</pubDate></item>
        <item><title>No place given</title><link>https://example.com/unknown</link></item>
        </channel></rss>'''.encode()
    with connect() as conn:
        conn.execute("DELETE FROM history_app.news_crawl_state")
    with patch('news.NEWS_RSS_URLS', ['https://example.com/rss']), \
            patch('news.fetch_feed', return_value=feed):
        refresh = client.post(f"/api/maps/{mid}/news/refresh", headers=ha)
        check(refresh.status_code == 200 and refresh.json()['inserted'] == 1
              and refresh.json()['skipped'] == 1, 'RSS ingestion and unknown-location exclusion')
        check(client.post(f"/api/maps/{mid}/news/refresh", headers=ha).json()['status'] == 'cooldown',
              'shared crawler cooldown')
        with connect() as conn:
            conn.execute("UPDATE history_app.news_crawl_state SET attempted_at=now()-interval '6 minutes'")
        check(client.post(f"/api/maps/{mid}/news/refresh", headers=ha).json()['inserted'] == 0,
              'duplicate URLs not inserted')
    markers = client.get(f"/api/maps/{mid}/news", headers=hb,
                         params={'country_code': 'JP', 'location_id': 'tokyo'}).json()['items']
    check(any(item['url'] == article_url and item['location_accuracy'] == 'representative'
              for item in markers), 'members can read geolocated article links')
    check(client.get(f"/api/maps/{mid}/news", headers=hc).status_code == 404, 'outsider news denied')
    check(client.post(f"/api/maps/{mid}/news/refresh", headers=hb).status_code == 403, 'member refresh denied')
    check(client.get(f"/api/maps/{mid}/news", headers=ha,
                     params={'location_id': 'tokyo', 'west': 170, 'east': -170,
                             'south': -90, 'north': 90}).json()['items'] == [], 'date-line viewport filter')
    race=client.post(f"/api/maps/{mid}/invitations",headers=ha).json()["code"]
    def join(h):
        return client.post("/api/maps/join",headers=h,json={"code":race}).status_code
    with ThreadPoolExecutor(max_workers=2) as pool:
        outcomes=list(pool.map(join,[hc,hd]))
    check(sorted(outcomes)==[200,409],"two concurrent acceptances, exactly one succeeds")
    cors=client.options("/api/maps",headers={
        "Origin":"http://localhost:5173",
        "Access-Control-Request-Method":"POST",
        "Access-Control-Request-Headers":"authorization,content-type"
    })
    check(cors.status_code==200 and cors.headers.get("access-control-allow-origin")=="http://localhost:5173",
          "React CORS")
    check("/api/maps/join" in client.get("/openapi.json").json()["paths"],"OpenAPI")
print(f"\n{passed} integration checks passed against your test PostgreSQL database.")
print("The test used uniquely named accounts. Dispose of the _test database when finished.")
