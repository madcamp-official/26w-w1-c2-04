"""Offline scheduling regression tests. No network or database writes."""
import sys
import types
from collections import Counter
from contextlib import contextmanager
from datetime import datetime, timedelta, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent / "backend"
sys.path.insert(0, str(ROOT))
rows = []
class FakeDB:
    def execute(self, query, params):
        now, start, end = params
        self.selected = [
            dict(row, retry_wait=bool(row.get("next_retry_at") and row["next_retry_at"] > now))
            for row in rows if start <= row["archive_at"] <= end
        ]
        return self
    def fetchall(self):
        return self.selected

@contextmanager
def connect():
    yield FakeDB()

db = types.ModuleType("db")
db.connect, db.init_db = connect, lambda: None
sys.modules["db"] = db
config = types.ModuleType("config")
config.GDELT_FILES_PER_CYCLE = 48
config.GDELT_REQUEST_GAP = 10
sys.modules["config"] = config
gkg = types.ModuleType("gkg_archive")
gkg.collect_archive = lambda timestamp: {"status": "ok"}
sys.modules["gkg_archive"] = gkg

import gdelt_scheduler as scheduler
KST = scheduler.KST
now = datetime(2027, 1, 1, 17, 0, tzinfo=KST)
start = datetime(2026, 12, 26, tzinfo=KST)
def stamp(moment):
    return moment.astimezone(timezone.utc).strftime("%Y%m%d%H%M%S")
def day_of(value):
    return datetime.strptime(value,"%Y%m%d%H%M%S").replace(tzinfo=timezone.utc).astimezone(KST).date()
def done(moment):
    rows.append({"archive_at": moment, "status": "completed"})

# 70 completed on first day, three today, and 70 outside the seven-day window.
for i in range(70):
    done(start + timedelta(minutes=15*i))
    done(start - timedelta(days=23) + timedelta(minutes=15*i))
for i in range(3):
    done(now.replace(hour=0, minute=0) + timedelta(minutes=15*i))

blocked = start + timedelta(days=2, hours=12)
rows.append({"archive_at": blocked, "status": "failed", "next_retry_at": now + timedelta(hours=1)})
plan = scheduler.pending_archives(now=now)
assert len(plan) == len(set(plan))
assert all(start.date() <= day_of(value) <= now.date() for value in plan)
assert stamp(blocked) not in plan
assert plan[0] == stamp(scheduler.latest_archive(now))
assert all(stamp(r["archive_at"]) not in plan for r in rows)
counts = Counter(map(day_of, plan[:96]))
assert start.date() not in counts
assert len(counts) == 6
# check rolling re-plan when a newer archive becomes available
planner = scheduler.ArchivePlanner()
first = planner.next(now)
assert first == plan[0]
done(scheduler.latest_archive(now))
next_now = now + timedelta(minutes=15)
second = planner.next(next_now)
assert second == stamp(scheduler.latest_archive(next_now))
assert first != second
# 429 and busy delay
assert scheduler.cooldown_seconds({"status":"rate_limited","retry_seconds":1800}) == 1800
assert scheduler.cooldown_seconds({"status":"busy"}) == 60
assert scheduler.cooldown_seconds({"status":"rate_limited","retry_at": (now+timedelta(minutes=5)).isoformat()}, now) == 301
try:
    scheduler.pending_archives(30, now)
    raise AssertionError("30-day range accepted")
except ValueError:
    pass
print("PASS: seven-day range, fairness, unique archives, retry wait, latest during backfill, cooldown.")
print("First 96 files / date:", dict(sorted(counts.items())))
