"""목록을 나누어 보내는 방법.

커서는 "마지막으로 보낸 항목의 시각과 번호"다. 다음 요청은 그 항목 다음부터 보낸다.
몇 번째인지로 나누면, 그 사이 새 뉴스가 들어왔을 때 같은 항목이 또 나오기 때문이다.
"""
import base64
import json
from datetime import datetime

from .errors import ApiError

Position = tuple[datetime, str]


def encode_cursor(position: Position, scope: list) -> str:
    seen_at, item_id = position
    text = json.dumps([seen_at.isoformat(), item_id, scope], ensure_ascii=False)
    return base64.urlsafe_b64encode(text.encode()).decode().rstrip("=")


def decode_cursor(cursor: str | None, scope: list) -> Position | None:
    """scope는 조회 조건이다. 커서를 만들 때와 조건이 다르면 쓸 수 없다."""
    if cursor is None:
        return None
    try:
        padded = cursor + "=" * (-len(cursor) % 4)
        seen_at, item_id, saved_scope = json.loads(base64.urlsafe_b64decode(padded))
        position = datetime.fromisoformat(seen_at), item_id
        if saved_scope != scope or position[0].tzinfo is None or not isinstance(item_id, str):
            raise ValueError
    except (ValueError, TypeError):
        raise ApiError(400, "INVALID_CURSOR", "목록을 처음부터 다시 불러와 주세요.") from None
    return position
