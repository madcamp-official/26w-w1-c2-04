"""신고 라우터의 DB 경계를 대신한다. 실제 SQL 저장·재시작 검증은 별도 테스트 DB에서 한다."""
from contextlib import nullcontext
from datetime import datetime, timezone

from . import fake_data


class Result:
    def __init__(self, row=None):
        self.row = row

    def fetchone(self):
        return self.row


class ReportsDb:
    def __init__(self):
        self.rows = []

    def transaction(self):
        return nullcontext()

    def execute(self, sql, params=()):
        if 'SELECT id FROM newsmap_app.news_articles' in sql:
            return Result({'id': params[0]} if fake_data.article_exists(params[0]) else None)
        if 'SELECT * FROM newsmap_app.geo_places' in sql:
            return Result({'id': params[0], 'latitude': 35, 'longitude': 129}
                          if params[0] == 'KR-26110' else None)
        if 'INSERT INTO newsmap_app.reports' in sql:
            row = dict(public_id=len(self.rows) + 1, created_at=datetime.now(timezone.utc),
                       article_id=params[1], reason=params[3])
            self.rows.append(row)
            return Result(row)
        raise AssertionError(f'예상하지 않은 SQL: {sql}')
