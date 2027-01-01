"""주소(URL)와 함수를 잇는 곳. 요청값을 확인하고 repository에서 받은 값을 돌려준다."""
from datetime import datetime, timedelta, timezone
from typing import Annotated

from fastapi import APIRouter, Query
from pydantic import AwareDatetime

from . import repository
from .errors import ApiError
from .schemas import MapLevel, MapResponse

KST = timezone(timedelta(hours=9))
MAX_RANGE = timedelta(days=7)

router = APIRouter(prefix="/api")


def resolve_range(
    start: datetime | None, end: datetime | None, now: datetime
) -> tuple[datetime, datetime]:
    """조회 기간을 확인한다. 둘 다 없으면 최근 24시간."""
    if start is None and end is None:
        return now - timedelta(hours=24), now
    if start is None or end is None:
        raise ApiError(400, "INVALID_RANGE", "from과 to를 함께 보내 주세요.")
    if start >= end:
        raise ApiError(400, "INVALID_RANGE", "from은 to보다 빨라야 합니다.")
    if end - start > MAX_RANGE:
        raise ApiError(400, "INVALID_RANGE", "조회 기간은 7일까지입니다.")
    return start.astimezone(KST), end.astimezone(KST)


@router.get("/map")
def get_map(
    level: MapLevel,
    from_: Annotated[AwareDatetime | None, Query(alias="from")] = None,
    to: AwareDatetime | None = None,
) -> MapResponse:
    """지역별 사건 수."""
    now = datetime.now(KST).replace(microsecond=0)
    start, end = resolve_range(from_, to, now)
    return MapResponse(
        level=level,
        from_=start,
        to=end,
        last_updated_at=repository.get_last_updated_at(now),
        places=repository.get_map_places(level, start, end, now),
    )
