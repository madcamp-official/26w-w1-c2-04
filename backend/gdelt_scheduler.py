import argparse
import asyncio
import heapq
import math
from collections import defaultdict, deque
from datetime import datetime, time, timedelta, timezone

from db import connect, init_db
from gkg_archive import collect_archive
from config import GDELT_FILES_PER_CYCLE, GDELT_REQUEST_GAP

KST = timezone(timedelta(hours=9))
HISTORY_DAYS = 7
POLL_SECONDS = 120
ARCHIVE_DELAY_MINUTES = 30
MAX_FILES_PER_CYCLE = GDELT_FILES_PER_CYCLE
REQUEST_GAP_SECONDS = GDELT_REQUEST_GAP
REPLAN_EVERY = 4


def latest_archive(now=None):
    target = (now or datetime.now(timezone.utc)).astimezone(timezone.utc)
    target -= timedelta(minutes=ARCHIVE_DELAY_MINUTES)
    return target.replace(minute=target.minute // 15 * 15, second=0, microsecond=0)


def _slot_ranks():
    # Stable order: noon, quarters, eighths, etc.; repeat planning does not bias the order.
    ranks = {}
    ranges = deque([(0, 96)])
    while ranges:
        lo, hi = ranges.popleft()
        if lo >= hi:
            continue
        mid = (lo + hi) // 2
        ranks[mid] = len(ranks)
        ranges.extend([(lo, mid), (mid + 1, hi)])
    return ranks


SLOT_RANKS = _slot_ranks()


def _slot_rank(moment):
    local = moment.astimezone(KST)
    return SLOT_RANKS[local.hour * 4 + local.minute // 15]


def pending_archives(days=HISTORY_DAYS, now=None, exclude=()):
    if not 1 <= days <= HISTORY_DAYS:
        raise ValueError(f"days must be between 1 and {HISTORY_DAYS}")

    now = now or datetime.now(timezone.utc)
    today = now.astimezone(KST).date()
    start = datetime.combine(today - timedelta(days=days - 1), time.min, KST)
    start = start.astimezone(timezone.utc)
    end = latest_archive(now)
    if start > end:
        return []

    with connect() as db:
        rows = db.execute("""
            SELECT archive_at, status,
                   COALESCE(next_retry_at > %s, FALSE) AS retry_wait
            FROM newsmap_app.gdelt_batches
            WHERE file_kind = 'translation'
              AND archive_at BETWEEN %s AND %s
        """, (now, start, end)).fetchall()

    completed = defaultdict(int)
    unavailable = set()
    exclude = set(exclude)
    for row in rows:
        moment = row["archive_at"]
        if row["status"] == "completed":
            completed[moment.astimezone(KST).date()] += 1
            unavailable.add(moment)
        elif row["retry_wait"]:
            unavailable.add(moment)

    result = []
    if end not in unavailable and end.strftime("%Y%m%d%H%M%S") not in exclude:
        result.append(end)
        completed[end.astimezone(KST).date()] += 1

    pending = defaultdict(list)
    cursor = start
    while cursor <= end:
        if (cursor != end and cursor not in unavailable
                and cursor.strftime("%Y%m%d%H%M%S") not in exclude):
            pending[cursor.astimezone(KST).date()].append(cursor)
        cursor += timedelta(minutes=15)

    queues = {
        day: deque(sorted(moments, key=_slot_rank))
        for day, moments in pending.items()
    }
    heap = [(completed[day], -day.toordinal(), day) for day in queues]
    heapq.heapify(heap)
    while heap:
        coverage, _, day = heapq.heappop(heap)
        result.append(queues[day].popleft())
        if queues[day]:
            heapq.heappush(heap, (coverage + 1, -day.toordinal(), day))

    return [moment.strftime("%Y%m%d%H%M%S") for moment in result]


class ArchivePlanner:
    # Refresh coverage and check for newly published archives during a long backfill.
    def __init__(self, days=HISTORY_DAYS):
        self.days = days
        self.attempted = set()
        self.queue = deque()
        self.last_archive = None
        self.last_plan_attempts = -REPLAN_EVERY

    def next(self, now=None):
        now = now or datetime.now(timezone.utc)
        newest = latest_archive(now)
        if (not self.queue or newest != self.last_archive
                or len(self.attempted) - self.last_plan_attempts >= REPLAN_EVERY):
            self.queue = deque(pending_archives(self.days, now, self.attempted))
            self.last_archive = newest
            self.last_plan_attempts = len(self.attempted)

        if not self.queue:
            return None
        timestamp = self.queue.popleft()
        self.attempted.add(timestamp)
        return timestamp


def cooldown_seconds(result, now=None):
    status = result.get("status")
    if status == "busy":
        return 60
    if status != "rate_limited":
        return 0

    if result.get("retry_at"):
        try:
            retry_at = datetime.fromisoformat(result["retry_at"])
            if retry_at.tzinfo is None:
                retry_at = retry_at.replace(tzinfo=timezone.utc)
            now = now or datetime.now(timezone.utc)
            return max(60, math.ceil((retry_at - now).total_seconds()) + 1)
        except (ValueError, TypeError):
            pass
    try:
        return max(60, int(result.get("retry_seconds", 1800)))
    except (TypeError, ValueError):
        return 1800


async def wait_or_stop(stop, seconds):
    try:
        await asyncio.wait_for(stop.wait(), timeout=seconds)
    except asyncio.TimeoutError:
        pass


async def poll_gdelt(stop):
    print(f"[GDELT] Scheduler started: last {HISTORY_DAYS} calendar days (KST)", flush=True)

    while not stop.is_set():
        delay = POLL_SECONDS
        planner = ArchivePlanner()
        try:
            for _ in range(MAX_FILES_PER_CYCLE):
                if stop.is_set():
                    break

                timestamp = await asyncio.to_thread(planner.next)
                if timestamp is None:
                    break
                if stop.is_set():
                    break

                result = await asyncio.to_thread(collect_archive, timestamp)
                print("[GDELT]", result, flush=True)
                cooldown = cooldown_seconds(result)
                if cooldown:
                    delay = cooldown
                    print(f"[GDELT] Paused for {delay}s", flush=True)
                    break

                if result.get("status") not in ("already_completed", "deferred"):
                    await wait_or_stop(stop, REQUEST_GAP_SECONDS)
            else:
                # Backlog remains possible: no unnecessary 15-minute full-cycle pause.
                delay = 60

        except Exception as error:
            print("[GDELT] Scheduler error:", type(error).__name__, flush=True)

        await wait_or_stop(stop, delay)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--once", action="store_true")
    args = parser.parse_args()

    init_db()
    try:
        if args.once:
            timestamp = ArchivePlanner().next()
            print(collect_archive(timestamp) if timestamp else {"status": "up_to_date"})
        else:
            asyncio.run(poll_gdelt(asyncio.Event()))
    except KeyboardInterrupt:
        print("[GDELT] Stopped")
