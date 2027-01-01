"""지도·기사 목록·집계가 함께 사용하는 수집 날짜 기준."""
from datetime import date, datetime, time, timedelta, timezone

KST = timezone(timedelta(hours=9))
SELECTABLE_DAYS = 7
# RSS는 저장 시각, GDELT는 파일 시각을 쓰되 실제 저장 시각보다 미래로 잡지 않는다.
SEEN_AT = "date_trunc('second', LEAST(a.observed_at, a.collected_at))"


def day_range(day: date | None, now: datetime) -> tuple[date, datetime, datetime]:
    today = now.astimezone(KST).date()
    day = day or today
    if not today - timedelta(days=SELECTABLE_DAYS - 1) <= day <= today:
        raise ValueError(f"조회 가능한 날짜는 오늘을 포함한 최근 {SELECTABLE_DAYS}일입니다.")
    start = datetime.combine(day, time.min, KST).astimezone(timezone.utc)
    return day, start, start + timedelta(days=1)
