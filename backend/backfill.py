import argparse
import time

from db import init_db
from gdelt_scheduler import (
    ArchivePlanner, HISTORY_DAYS, REQUEST_GAP_SECONDS,
    cooldown_seconds
)
from gkg_archive import collect_archive


def backfill(days, max_files):
    planner = ArchivePlanner(days)
    stats = dict(completed=0, inserted=0, duplicates=0, failed=0, attempted=0)

    for index in range(1, max_files + 1):
        timestamp = planner.next()
        if timestamp is None:
            print("No available archives remain in the selected date range.", flush=True)
            break

        print(f"[{index}/{max_files}] {timestamp}", flush=True)
        result = collect_archive(timestamp)
        print(result, flush=True)
        stats["attempted"] += 1

        if result["status"] == "ok":
            stats["completed"] += 1
            stats["inserted"] += result["inserted"]
            stats["duplicates"] += result["duplicates"]
        elif result["status"] == "failed":
            stats["failed"] += 1

        delay = cooldown_seconds(result)
        if delay:
            print(f"Paused: {result['status']}. Retry after {delay}s.", flush=True)
            break

        if index < max_files and result["status"] not in ("already_completed", "deferred"):
            time.sleep(REQUEST_GAP_SECONDS)

    print(stats, flush=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--days", type=int, default=HISTORY_DAYS)
    parser.add_argument("--max-files", type=int, default=96)
    args = parser.parse_args()

    if not 1 <= args.days <= HISTORY_DAYS:
        parser.error(f"--days must be between 1 and {HISTORY_DAYS}")
    if args.max_files <= 0:
        parser.error("--max-files must be positive")

    init_db()
    try:
        backfill(args.days, args.max_files)
    except KeyboardInterrupt:
        print("Backfill stopped. Completed archives are retained.", flush=True)
