"""서버의 시작점. backend 폴더에서 실행: python -m uvicorn app.main:app --reload"""
from pathlib import Path
from contextlib import asynccontextmanager
import asyncio

from fastapi import FastAPI
from fastapi.middleware.gzip import GZipMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles

from .errors import ApiError, add_error_handlers
from .routes import router
from config import GOOGLE_CLIENT_ID
from routers import auth, bookmarks, news, reports
from db import init_reports

# npm run build가 만드는 폴더. 개발할 때는 없어도 된다.
ROOT = Path(__file__).resolve().parents[2]
FRONTEND_DIST = ROOT / "frontend" / "dist"
MAP_TILES = ROOT / "map-tiles"  # scripts/download_map.py가 받아 둔 배경 지도 조각

@asynccontextmanager
async def lifespan(app: FastAPI):
    await asyncio.to_thread(init_reports)
    yield


app = FastAPI(title="뉴스 지도 API", lifespan=lifespan)
app.add_middleware(GZipMiddleware)  # 지도 경계 파일이 커서 압축해 보낸다.
add_error_handlers(app)
app.include_router(router)
app.include_router(auth.router)
app.include_router(bookmarks.router)
app.include_router(news.router)
app.include_router(reports.router)


@app.get('/api/auth/config', tags=['Auth'])
def auth_config():
    """Google 브라우저 인증에 필요한 공개 클라이언트 ID만 전달한다."""
    return {'google_client_id': GOOGLE_CLIENT_ID or None}


@app.get("/tiles/{z}/{x}/{y}", include_in_schema=False)
def get_map_tile(z: int, x: int, y: int) -> FileResponse:
    """배경 지도 조각. 이미 압축된 파일이라 그대로 보낸다."""
    path = MAP_TILES / str(z) / str(x) / f"{y}.mvt.gz"
    if not path.is_file():
        raise ApiError(404, "NOT_FOUND", "지도 조각이 없습니다.")
    return FileResponse(
        path,
        media_type="application/vnd.mapbox-vector-tile",
        headers={"Content-Encoding": "gzip", "Cache-Control": "public, max-age=604800"},
    )


# 배포에서는 화면도 같은 주소에서 보낸다. "/"는 모든 주소와 맞으므로 API보다 뒤에 둔다.
if FRONTEND_DIST.is_dir():
    app.mount("/", StaticFiles(directory=FRONTEND_DIST, html=True))
