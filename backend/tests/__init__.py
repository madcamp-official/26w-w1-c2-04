"""API 테스트. DB 없이 돌도록 queries.py 대신 가짜 데이터를 쓴다."""
import os

# config.py가 꼭 있어야 한다고 확인하는 값. 실제로 접속하지는 않는다.
os.environ["DATABASE_URL"] = "postgresql://unused:unused@127.0.0.1:1/unused_test"
os.environ["JWT_SECRET"] = "unit-test-secret-key-at-least-32-bytes"

from app import repository  # noqa: E402

from . import fake_data  # noqa: E402

repository.queries = fake_data
