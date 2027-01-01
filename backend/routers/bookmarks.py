from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query

from db import get_db
from security import current_user
from schemas import NewsPage
from routers.news import ARTICLE_SELECT

router = APIRouter(
    prefix="/api/bookmarks",
    tags=["Bookmarks"]
)


@router.get("", response_model=NewsPage)
def list_bookmarks(
    limit: Annotated[int, Query(ge=1, le=200)] = 100,
    offset: Annotated[int, Query(ge=0)] = 0,
    user=Depends(current_user),
    db=Depends(get_db),
):
    rows = db.execute(
        ARTICLE_SELECT + """
        JOIN newsmap_app.bookmarks b
            ON b.article_id = a.id
        WHERE b.user_id = %s
        ORDER BY b.created_at DESC, a.id
        LIMIT %s OFFSET %s
        """,
        (user["id"], limit + 1, offset)
    ).fetchall()

    return {
        "items": rows[:limit],
        "limit": limit,
        "offset": offset,
        "has_more": len(rows) > limit
    }


@router.post("/{article_id}")
def save_bookmark(
    article_id: UUID,
    user=Depends(current_user),
    db=Depends(get_db),
):
    with db.transaction():
        article = db.execute("""
            SELECT id
            FROM newsmap_app.news_articles
            WHERE id = %s
            FOR KEY SHARE
        """, (article_id,)).fetchone()

        if not article:
            raise HTTPException(404, "기사를 찾을 수 없습니다.")

        db.execute("""
            INSERT INTO newsmap_app.bookmarks
                (user_id, article_id)
            VALUES (%s, %s)
            ON CONFLICT DO NOTHING
        """, (user["id"], article_id))

    return {
        "saved": True,
        "article_id": article_id
    }


@router.delete("/{article_id}", status_code=204)
def remove_bookmark(
    article_id: UUID,
    user=Depends(current_user),
    db=Depends(get_db),
):
    db.execute("""
        DELETE FROM newsmap_app.bookmarks
        WHERE user_id = %s
          AND article_id = %s
    """, (user["id"], article_id))