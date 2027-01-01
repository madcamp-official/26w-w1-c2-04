"""서버의 시작점. backend 폴더에서 실행: python -m uvicorn app.main:app --reload"""
from fastapi import FastAPI

from .errors import add_error_handlers
from .routes import router

app = FastAPI(title="뉴스 지도 API")
add_error_handlers(app)
app.include_router(router)
