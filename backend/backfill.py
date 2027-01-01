import argparse
import time

from datetime import datetime, timedelta, timezone
from zoneinfo import ZoneInfo

import httpx

from gkg_archive import collect_archive


KST = ZoneInfo("Asia/Seoul")


def backfill(days=30, hours=(12,), limit=100):
    now = datetime.now(KST)
    today = now.date()

    total_inserted = 0
    total_duplicates = 0

    timestamps = []

    for offset in range(days - 1, -1, -1):
        target_date = today - timedelta(days=offset)

        for hour in hours:
            target = datetime(
                target_date.year,
                target_date.month,
                target_date.day,
                hour,
                0,
                tzinfo=KST
            )

            # 아직 생성되지 않았을 가능성이 있는 파일 제외
            if target > now - timedelta(minutes=30):
                continue

            timestamp = target.astimezone(
                timezone.utc
            ).strftime("%Y%m%d%H%M%S")

            timestamps.append((target, timestamp))

    for index, (target, timestamp) in enumerate(timestamps):

        print(
            f"\n[{index + 1}/{len(timestamps)}] "
            f"{target.strftime('%Y-%m-%d %H:%M')} KST"
        )

        try:
            result = collect_archive(timestamp, limit)

            total_inserted += result["inserted"]
            total_duplicates += result["duplicates"]

            print(result)

        except httpx.HTTPStatusError as error:
            status = error.response.status_code

            if status == 429:
                print("Rate limit reached. Stopping.")
                break

            if status == 404:
                print("Archive not found. Skipping.")
            else:
                print(f"HTTP error: {error}")
                break

        except Exception as error:
            print(f"Collection failed: {error}")
            break

        if index < len(timestamps) - 1:
            time.sleep(10)

    print("\n===== Collection Result =====")
    print(f"Inserted: {total_inserted}")
    print(f"Duplicates: {total_duplicates}")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()

    parser.add_argument("--days", type=int, default=30)
    parser.add_argument("--hours", nargs="+", type=int, default=[12])
    parser.add_argument("--limit", type=int, default=100)

    args = parser.parse_args()

    if not 1 <= args.days <= 30:
        parser.error("--days must be between 1 and 30")

    if any(hour < 0 or hour > 23 for hour in args.hours):
        parser.error("--hours must be between 0 and 23")

    if args.limit <= 0:
        parser.error("--limit must be positive")

    backfill(
        args.days,
        sorted(set(args.hours)),
        args.limit
    )