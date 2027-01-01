"""서버의 시작점. backend 폴더에서 실행: python -m uvicorn app.main:app --reload"""
from pathlib import Path

from fastapi import FastAPI
from fastapi.middleware.gzip import GZipMiddleware
from fastapi.staticfiles import StaticFiles

from .errors import add_error_handlers
from .routes import router

# npm run build가 만드는 폴더. 개발할 때는 없어도 된다.
FRONTEND_DIST = Path(__file__).resolve().parents[2] / "frontend" / "dist"

app = FastAPI(title="뉴스 지도 API")
app.add_middleware(GZipMiddleware)  # 지도 경계 파일이 커서 압축해 보낸다.
add_error_handlers(app)
app.include_router(router)

# 배포에서는 화면도 같은 주소에서 보낸다. "/"는 모든 주소와 맞으므로 API보다 뒤에 둔다.
if FRONTEND_DIST.is_dir():
    app.mount("/", StaticFiles(directory=FRONTEND_DIST, html=True))
