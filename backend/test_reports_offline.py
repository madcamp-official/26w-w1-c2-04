"""Offline route contract checks, using fake DB; does not contact Supabase."""
import sys,types,os
from pathlib import Path
from datetime import datetime,timezone
from uuid import uuid4
from contextlib import nullcontext
from fastapi import FastAPI
from fastapi.testclient import TestClient

sys.path.insert(0,str(Path(__file__).resolve().parent/"backend"))
fake=types.ModuleType("psycopg")
fake.Error=type("DBError",(Exception,),{})
fake.OperationalError=type("OperationalError",(fake.Error,),{})
sys.modules["psycopg"]=fake
db=types.ModuleType("db")
db.get_db=lambda: None
sys.modules["db"]=db
cluster=types.ModuleType("news_clustering")
cluster.LOCK_ID=1
cluster.refresh_story=lambda *args: None
sys.modules["news_clustering"]=cluster
from routers import reports

article_id=uuid4()
now=datetime.now(timezone.utc)
article={"id":article_id,"title":"Test","publisher":"Test","url":"https://example.com","observed_at":now,
         "collected_at":now,"published_at":None,"manual_override":False,"manual_place_status":None,
         "primary_location_id":None,"place_status":"unresolved","story_id":None}
place={"id":"KR-26","name":"부산","kind":"admin1","country_code":"KR","admin1_code":"KR-26",
       "admin2_code":None,"latitude":35.18,"longitude":129.07}
record={"public_id":501,"article_id":article_id,"status":"pending","reason_type":"wrong_region",
        "reason":"test","suggested_place_id":"KR-26","created_at":now,"reviewed_at":None,"resolution":None}
class Result:
    def __init__(self,row=None,rows=None): self.row=row;self.rows=rows
    def fetchone(self): return self.row
    def fetchall(self): return self.rows
class FakeDB:
    def transaction(self): return nullcontext()
    def execute(self,sql,params=()):
        q=" ".join(sql.split())
        if "COUNT(*) AS n" in q: return Result({"n":1})
        if "to_jsonb(a)" in q: return Result(rows=[dict(record,article_row=article,place_row=None)])
        if "SELECT * FROM newsmap_app.reports" in q: return Result(record)
        if "SELECT * FROM newsmap_app.geo_places" in q: return Result(place if params[0]=="KR-26" else None)
        if "SELECT id FROM newsmap_app.news_articles" in q: return Result({"id":article_id} if params[0]==article_id else None)
        if "SELECT id,story_id" in q: return Result(article)
        if "SELECT * FROM newsmap_app.news_articles" in q: return Result(article)
        if "INSERT INTO newsmap_app.reports" in q: return Result(record)
        if "UPDATE newsmap_app.news_articles" in q:
            article.update(primary_location_id=params[0],place_status=params[1],manual_override=True,manual_place_status=params[2])
        if "UPDATE newsmap_app.reports" in q:
            record.update(status=params[0],resolution=params[1],reviewed_at=now);return Result(record)
        return Result()
app=FastAPI()
app.include_router(reports.router)
app.dependency_overrides[reports.get_db]=FakeDB
os.environ["ADMIN_KEY"]="x"*40
client=TestClient(app)
key={"X-Admin-Key":"x"*40}
payload={"article_id":str(article_id),"reason_type":"wrong_region","reason":"test","suggested_place_id":"KR-26"}
assert client.post("/api/reports",json=payload).status_code==201
assert client.post("/api/reports",json={**payload,"reason":""}).status_code==422
assert client.get("/api/admin/reports").status_code==401
lst=client.get("/api/admin/reports",headers=key)
assert lst.status_code==200, lst.text
assert lst.json()["data"]["items"][0]["report"]["status"]=="open"
assert client.get("/api/admin/reports?cursor=bad",headers=key).status_code==400
assert client.patch("/api/admin/reports/501",headers=key,json={"status":"applied","resolution":"test"}).status_code==422
review={"status":"applied","place_status":"located","place_id":"KR-26","resolution":"confirmed"}
r=client.patch("/api/admin/reports/501",headers=key,json=review)
assert r.status_code==200,r.text
assert r.json()["data"]["article"]["place"]["id"]=="KR-26"
assert article["manual_override"] is True
assert client.patch("/api/admin/reports/501",headers=key,json=review).status_code==409
for i in range(4): assert client.post("/api/reports",json=payload).status_code==201
assert client.post("/api/reports",json=payload).status_code==429
print("PASS: report create, validation, admin auth/list, cursor, apply, duplicate review, rate limit")
