import argparse
import time

from db import init_db
from gdelt_scheduler import (
    pending_archives,
    REQUEST_GAP_SECONDS
)
from gkg_archive import collect_archive


def backfill(days, max_files):

    candidates = pending_archives(days)

    selected = candidates[:max_files]

    print(f"Pending archives: {len(candidates)}")

    total_inserted = 0
    total_duplicates = 0
    completed = 0

    for index, timestamp in enumerate(selected, 1):

        print(
            f"[{index}/{len(selected)}] {timestamp}",
            flush=True
        )

        result = collect_archive(timestamp)

        print(result, flush=True)

        if result["status"] in (
            "rate_limited", "busy"
        ):
            break

        if result["status"] == "ok":

            completed += 1
            total_inserted += result["inserted"]
            total_duplicates += result["duplicates"]

        if index < len(selected):

            time.sleep(REQUEST_GAP_SECONDS)

    print({
        "completed": completed,
        "inserted": total_inserted,
        "duplicates": total_duplicates
    })


if __name__ == "__main__":

    parser = argparse.ArgumentParser()

    parser.add_argument(
        "--days",
        type=int,
        default=30
    )

    parser.add_argument(
        "--max-files",
        type=int,
        default=96
    )

    args = parser.parse_args()

    if not 1 <= args.days <= 30:
        parser.error("--days must be between 1 and 30")

    if args.max_files <= 0:
        parser.error("--max-files must be positive")

    init_db()

    backfill(args.days, args.max_files)