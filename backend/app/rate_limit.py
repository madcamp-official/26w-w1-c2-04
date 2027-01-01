"""같은 접속 주소에서 신고를 너무 많이 보내지 못하게 막는다.

접속 주소는 메모리에만 1분 동안 두고 저장하지 않는다.
"""
from datetime import datetime, timedelta

from fastapi import Request

from .errors import ApiError

WINDOW = timedelta(minutes=1)
MAX_REPORTS = 5

_recent: dict[str, list[datetime]] = {}


def check_report_limit(request: Request, now: datetime) -> None:
    # 캠프 터널(Cloudflare)을 거치면 접속 주소가 모두 같아 보여서, 터널이 알려 주는 주소를 먼저 쓴다.
    peer = request.client.host if request.client else ""
    address = request.headers.get("CF-Connecting-IP") or peer

    # 1분이 지난 기록은 모든 주소에서 지운다.
    for key in list(_recent):
        _recent[key] = [t for t in _recent[key] if now - t < WINDOW]
        if not _recent[key]:
            del _recent[key]

    times = _recent.setdefault(address, [])
    if len(times) >= MAX_REPORTS:
        raise ApiError(429, "TOO_MANY_REPORTS", "신고가 너무 많습니다. 1분 뒤에 다시 시도해 주세요.")
    times.append(now)
