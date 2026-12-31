from datetime import datetime
from uuid import UUID
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Query

from db import get_db
from news import collect_news
from news_locations import public_locations
from routers.maps import map_summary, require_owner
from schemas import NewsPage, NewsRefresh
from security import current_user

router = APIRouter(prefix='/api/maps/{map_id}/news', tags=['World news'])


@router.get('/locations')
def locations(map_id: UUID, user=Depends(current_user), db=Depends(get_db)):
    map_summary(db, map_id, user['id'])
    return public_locations()


@router.get('', response_model=NewsPage)
def list_news(
    map_id: UUID,
    country_code: Annotated[str | None, Query(pattern='^[A-Z]{2}$')] = None,
    location_id: Annotated[str | None, Query(max_length=60)] = None,
    west: Annotated[float | None, Query(ge=-180, le=180)] = None,
    south: Annotated[float | None, Query(ge=-90, le=90)] = None,
    east: Annotated[float | None, Query(ge=-180, le=180)] = None,
    north: Annotated[float | None, Query(ge=-90, le=90)] = None,
    since: datetime | None = None,
    limit: Annotated[int, Query(ge=1, le=200)] = 100,
    offset: Annotated[int, Query(ge=0, le=100000)] = 0,
    user=Depends(current_user), db=Depends(get_db),
):
    map_summary(db, map_id, user['id'])
    clauses, params = [], []
    bounds = (west, south, east, north)
    if any(v is not None for v in bounds):
        if any(v is None for v in bounds) or south > north:
            raise HTTPException(422, 'west/south/east/north를 모두 지정하고 south <= north로 설정하세요.')
        clauses.append('latitude BETWEEN %s AND %s')
        params.extend((south, north))
        # west > east means a viewport crossing the international date line.
        clauses.append('longitude BETWEEN %s AND %s' if west <= east
                       else '(longitude >= %s OR longitude <= %s)')
        params.extend((west, east))
    for column, value in (('country_code', country_code), ('location_id', location_id)):
        if value is not None:
            clauses.append(f'{column} = %s')
            params.append(value)
    if since is not None:
        if since.tzinfo is None:
            raise HTTPException(422, 'since에는 시간대(Z 또는 +09:00 등)를 포함하세요.')
        clauses.append('COALESCE(published_at,collected_at) >= %s')
        params.append(since)
    where = ' WHERE ' + ' AND '.join(clauses) if clauses else ''
    rows = db.execute('SELECT * FROM history_app.news_articles' + where
                      + ' ORDER BY COALESCE(published_at,collected_at) DESC,id LIMIT %s OFFSET %s',
                      (*params, limit + 1, offset)).fetchall()
    return dict(items=rows[:limit], limit=limit, offset=offset, has_more=len(rows) > limit)


@router.post('/refresh', response_model=NewsRefresh)
def refresh(map_id: UUID, user=Depends(current_user), db=Depends(get_db)):
    require_owner(db, map_id, user['id'])
    result = collect_news()
    if result['status'] == 'failed':
        raise HTTPException(502, '뉴스 수집처에 연결하지 못했습니다. 기존 기사는 계속 조회할 수 있습니다.')
    return result
