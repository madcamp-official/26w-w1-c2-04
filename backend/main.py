from contextlib import asynccontextmanager
import asyncio

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from fastapi.middleware.cors import CORSMiddleware

from config import FRONTEND_ORIGINS, NEWS_POLL_SECONDS
from db import init_db
from routers import auth, news, bookmarks, reports
from news import poll_news
from gdelt_scheduler import poll_gdelt


@asynccontextmanager
async def lifespan(app: FastAPI):

    init_db()

    stop = asyncio.Event()
    tasks = []

    if NEWS_POLL_SECONDS:

        # RSS 자동 수집
        tasks.append(
            asyncio.create_task(poll_news(stop))
        )

        # GDELT 자동 수집
        tasks.append(
            asyncio.create_task(poll_gdelt(stop))
        )

    try:
        yield

    finally:
        stop.set()

        if tasks:
            await asyncio.gather(*tasks)


app = FastAPI(
    title="World News Map API",
    version="0.3.0",
    lifespan=lifespan
)


app.add_middleware(
    CORSMiddleware,
    allow_origins=FRONTEND_ORIGINS,
    allow_credentials=False,
    allow_methods=["GET", "POST", "DELETE"],
    allow_headers=["Authorization", "Content-Type"],
)


@app.exception_handler(RequestValidationError)
async def validation_error(
    request: Request,
    exc: RequestValidationError
):
    errors = [
        {
            "loc": list(e["loc"]),
            "msg": e["msg"],
            "type": e["type"]
        }
        for e in exc.errors()
    ]

    return JSONResponse(
        status_code=422,
        content={"detail": errors}
    )


app.include_router(auth.router)
app.include_router(reports.router)
app.include_router(bookmarks.router)
app.include_router(news.router)


@app.get("/")
def root():
    return {"status": "ok"}