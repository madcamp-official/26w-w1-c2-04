import base64
import hashlib
import hmac
import json
import os
import time
from collections import deque
from datetime import datetime
from threading import Lock
from typing import Literal
from uuid import uuid4, UUID

import psycopg
from fastapi import APIRouter, Depends, Header, HTTPException, Query, Request
from fastapi.exceptions import RequestValidationError
from fastapi.encoders import jsonable_encoder
from fastapi.responses import JSONResponse
from fastapi.routing import APIRoute
from pydantic import BaseModel, Field, field_validator, model_validator

from db import get_db
from news_clustering import LOCK_ID, refresh_story


class ReportError(HTTPException):
    def __init__(self, status, code, message, headers=None):
        super().__init__(status, detail={"code": code, "message": message}, headers=headers)


class ReportRoute(APIRoute):
    def get_route_handler(self):
        original = super().get_route_handler()
        async def handler(request):
            try:
                return await original(request)
            except RequestValidationError:
                return fail(422, "INVALID_INPUT", "요청값의 형식 또는 허용 범위를 확인해 주세요.")
            except ReportError as e:
                return fail(e.status_code, e.detail["code"], e.detail["message"], e.headers)
            except psycopg.OperationalError:
                return fail(503, "SERVICE_UNAVAILABLE", "서비스에 일시적으로 연결할 수 없습니다.")
            except psycopg.Error:
                return fail(500, "INTERNAL_ERROR", "서버 오류가 발생했습니다.")
        return handler


def ok(data):
    return {"success": True, "data": data, "error": None}


def fail(status, code, message, headers=None):
    return JSONResponse(status_code=status, content={
        "success": False, "data": None, "error": {"code": code, "message": message}
    }, headers=headers)


def missing(message="요청한 리소스를 찾을 수 없습니다."):
    return ReportError(404, "NOT_FOUND", message)


router = APIRouter(prefix="/api", tags=["Reports"], route_class=ReportRoute)
Reason = Literal["wrong_region", "no_location", "ambiguous", "other"]
PlaceStatus = Literal["located", "none", "hold"]
ReportStatus = Literal["open", "applied", "rejected", "all"]


class ReportInput(BaseModel):
    article_id: UUID
    reason_type: Reason
    reason: str = Field(max_length=500)
    suggested_place_id: str | None = Field(default=None, max_length=100)

    @field_validator("reason", mode="before")
    @classmethod
    def trim(cls, value):
        if not isinstance(value, str) or not value.strip():
            raise ValueError("reason required")
        return value.strip()


class ReviewInput(BaseModel):
    status: Literal["applied", "rejected"]
    place_status: PlaceStatus | None = None
    place_id: str | None = Field(default=None, max_length=100)
    resolution: str = Field(max_length=500)

    @field_validator("resolution", mode="before")
    @classmethod
    def trim(cls, value):
        if not isinstance(value, str) or not value.strip():
            raise ValueError("resolution required")
        return value.strip()

    @model_validator(mode="after")
    def check_fields(self):
        if self.status == "rejected":
            if self.place_status is not None or self.place_id is not None:
                raise ValueError("rejected cannot have place fields")
        elif self.place_status is None:
            raise ValueError("place_status required")
        elif self.place_status == "located":
            if not self.place_id or not self.place_id.strip():
                raise ValueError("place_id required")
        elif self.place_id is not None:
            raise ValueError("place_id must be null")
        return self


_attempts = {}
_rate_lock = Lock()


def check_rate(request):
    address = request.client.host if request.client else "unknown"
    now = time.monotonic()
    with _rate_lock:
        expired = [key for key, q in _attempts.items() if not q or now-q[-1] >= 60]
        for key in expired:
            _attempts.pop(key, None)
        if address not in _attempts and len(_attempts) >= 10000:
            raise ReportError(429, "TOO_MANY_REPORTS", "잠시 후 다시 시도해 주세요.", {"Retry-After": "60"})
        q = _attempts.setdefault(address, deque())
        while q and now - q[0] >= 60:
            q.popleft()
        if len(q) >= 5:
            raise ReportError(429, "TOO_MANY_REPORTS", "신고 요청 횟수를 초과했습니다.", {"Retry-After": "60"})
        q.append(now)


def require_admin(x_admin_key: str | None = Header(None, alias="X-Admin-Key")):
    expected = os.getenv("ADMIN_KEY", "")
    if len(expected.encode()) < 32:
        raise ReportError(503, "SERVICE_UNAVAILABLE", "관리자 인증이 설정되지 않았습니다.")
    if not x_admin_key or not hmac.compare_digest(expected.encode(), x_admin_key.encode()):
        raise ReportError(401, "UNAUTHORIZED", "관리자 인증이 필요합니다.")
    return expected.encode()


def get_place(db, place_id):
    if place_id is None:
        return None
    row = db.execute("SELECT * FROM newsmap_app.geo_places WHERE id=%s", (place_id,)).fetchone()
    if not row or row["latitude"] is None or row["longitude"] is None:
        raise missing("제안한 장소를 찾을 수 없습니다.")
    return row


def external_place(row):
    if not row:
        return None
    return {"id": row["id"], "name": row["name"], "level": {
        "admin1": "sido", "admin2": "sigungu"
    }.get(row["kind"], row["kind"]), "country_code": row["country_code"],
        "lat": row["latitude"], "lng": row["longitude"]}


def external_status(status):
    return {"pending": "open", "reviewed": "open", "resolved": "applied", "rejected": "rejected"}[status]


def report_data(row):
    return {"id": str(row["public_id"]), "article_id": row["article_id"],
            "reason_type": row["reason_type"], "reason": row["reason"],
            "suggested_place_id": row["suggested_place_id"], "status": external_status(row["status"]),
            "created_at": row["created_at"], "reviewed_at": row["reviewed_at"], "resolution": row["resolution"]}


def article_response(row, place):
    status = row["manual_place_status"] if row["manual_override"] else None
    if not status:
        status = "located" if place else ("hold" if row["place_status"] == "resolved" else "none")
    return {"id": row["id"], "title": row["title"], "outlet_name": row["publisher"],
            "url": row["url"], "seen_at": row["observed_at"] or row["collected_at"],
            "published_at": row["published_at"], "place_status": status, "place": external_place(place)}


def article_data(db, article_id):
    row = db.execute("SELECT * FROM newsmap_app.news_articles WHERE id=%s", (article_id,)).fetchone()
    if not row:
        raise missing("기사를 찾을 수 없습니다.")
    place = get_place(db, row["primary_location_id"]) if row["primary_location_id"] else None
    return article_response(row, place)


@router.post("/reports", status_code=201)
def create_report(body: ReportInput, request: Request, db=Depends(get_db)):
    check_rate(request)
    with db.transaction():
        if not db.execute("SELECT id FROM newsmap_app.news_articles WHERE id=%s FOR KEY SHARE",
                          (body.article_id,)).fetchone():
            raise missing("기사를 찾을 수 없습니다.")
        get_place(db, body.suggested_place_id)
        row = db.execute("""
            INSERT INTO newsmap_app.reports
                (id,article_id,reason_type,reason,suggested_place_id,status)
            VALUES (%s,%s,%s,%s,%s,'pending')
            RETURNING public_id,created_at
        """, (uuid4(), body.article_id, body.reason_type, body.reason, body.suggested_place_id)).fetchone()
    return ok({"id": str(row["public_id"]), "status": "open", "created_at": row["created_at"]})


def make_cursor(row, status, key):
    payload = json.dumps([status, row["created_at"].isoformat(), str(row["public_id"])],
                         separators=(",", ":")).encode()
    token = base64.urlsafe_b64encode(payload).decode().rstrip("=")
    return token + "." + hmac.new(key, token.encode(), hashlib.sha256).hexdigest()


def parse_cursor(cursor, status, key):
    try:
        if len(cursor) > 512:
            raise ValueError
        token, sig = cursor.split(".")
        expected = hmac.new(key, token.encode(), hashlib.sha256).hexdigest()
        if not hmac.compare_digest(sig, expected):
            raise ValueError
        actual_status, created, public_id = json.loads(base64.urlsafe_b64decode(token+"="*(-len(token)%4)))
        t = datetime.fromisoformat(created)
        n = int(public_id)
        if actual_status != status or t.tzinfo is None or not 1 <= n <= 9223372036854775807:
            raise ValueError
        return t, n
    except (ValueError, TypeError, OverflowError, UnicodeError):
        raise ReportError(400, "INVALID_CURSOR", "유효하지 않은 커서입니다.") from None


@router.get("/admin/reports")
def list_reports(status: ReportStatus = "open",
                 limit: int = Query(20, ge=1, le=50), cursor: str | None = None,
                 key=Depends(require_admin), db=Depends(get_db)):
    filters = {"open": ["pending", "reviewed"], "applied": ["resolved"], "rejected": ["rejected"],
               "all": ["pending", "reviewed", "resolved", "rejected"]}
    params = [filters[status]]
    where = "r.article_id IS NOT NULL AND r.status = ANY(%s)"
    total = db.execute("SELECT COUNT(*) AS n FROM newsmap_app.reports r WHERE "+where, params).fetchone()["n"]
    if cursor:
        where += " AND (r.created_at, r.public_id) < (%s,%s)"
        params.extend(parse_cursor(cursor,status,key))
    rows = db.execute("""
        SELECT r.*, to_jsonb(a) AS article_row, to_jsonb(p) AS place_row
        FROM newsmap_app.reports r
        JOIN newsmap_app.news_articles a ON a.id=r.article_id
        LEFT JOIN newsmap_app.geo_places p ON p.id=a.primary_location_id
        WHERE """+where+" ORDER BY r.created_at DESC, r.public_id DESC LIMIT %s",
        (*params, limit+1)).fetchall()
    has_more = len(rows) > limit
    rows = rows[:limit]
    return ok({"status": status, "total_count": total,
               "items": [{"report": report_data(r), "article": article_response(r["article_row"],r["place_row"])} for r in rows],
               "page": {"limit": limit, "has_more": has_more,
                        "next_cursor": make_cursor(rows[-1],status,key) if has_more else None}})


def apply_location(db, article_id, body):
    place = get_place(db, body.place_id) if body.place_status == "located" else None
    db.execute("DELETE FROM newsmap_app.article_locations WHERE article_id=%s", (article_id,))
    if place:
        db.execute("""
            INSERT INTO newsmap_app.article_locations
                (article_id,location_id,location_name,location_kind,country_code,
                 admin1_code,admin2_code,latitude,longitude)
            VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s)
        """, (article_id,place["id"],place["name"],place["kind"],place["country_code"],
              place["admin1_code"],place["admin2_code"],place["latitude"],place["longitude"]))
    db.execute("""
        UPDATE newsmap_app.news_articles
        SET primary_location_id=%s, place_status=%s, manual_override=TRUE, manual_place_status=%s
        WHERE id=%s
    """, (place["id"] if place else None,"resolved" if place else "unresolved",body.place_status,article_id))


@router.patch("/admin/reports/{report_id}")
def review_report(report_id: int, body: ReviewInput, key=Depends(require_admin), db=Depends(get_db)):
    if not 1 <= report_id <= 9223372036854775807:
        raise ReportError(422,"INVALID_INPUT","신고 번호를 확인해 주세요.")
    with db.transaction():
        db.execute("SELECT pg_advisory_xact_lock(%s)", (LOCK_ID,))
        row = db.execute("SELECT * FROM newsmap_app.reports WHERE public_id=%s AND article_id IS NOT NULL FOR UPDATE",
                         (report_id,)).fetchone()
        if not row:
            raise missing()
        if external_status(row["status"]) != "open":
            raise ReportError(409,"ALREADY_REVIEWED","이미 처리된 신고입니다.")
        article = db.execute("SELECT id,story_id FROM newsmap_app.news_articles WHERE id=%s FOR UPDATE",
                             (row["article_id"],)).fetchone()
        if not article:
            raise missing("기사를 찾을 수 없습니다.")
        story_id = article["story_id"]
        if body.status == "applied":
            apply_location(db, article["id"], body)
            if story_id:
                refresh_story(db,story_id)
        reviewed = db.execute("""
            UPDATE newsmap_app.reports SET status=%s, reviewed_at=NOW(), resolution=%s
            WHERE public_id=%s RETURNING *
        """, ("resolved" if body.status=="applied" else "rejected",body.resolution,report_id)).fetchone()
        story = db.execute("SELECT * FROM newsmap_app.stories WHERE id=%s", (story_id,)).fetchone() if story_id else None
        story_place = get_place(db,story["primary_location_id"]) if story and story["primary_location_id"] else None
        story_status = None
        if story:
            if story_place:
                story_status = "located"
            else:
                member = db.execute("""
                    SELECT EXISTS (
                        SELECT 1 FROM newsmap_app.news_articles
                        WHERE story_id=%s AND
                            (primary_location_id IS NOT NULL OR place_status='resolved'
                             OR manual_place_status='hold')
                    ) AS ambiguous
                """, (story_id,)).fetchone()
                story_status = "hold" if member["ambiguous"] else "none"
        data = {"report": report_data(reviewed), "article": article_data(db,article["id"]), "story_id": story_id,
                "story_place_status": story_status, "story_place": external_place(story_place)}
    return ok(data)
