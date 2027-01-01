import asyncio
import argparse

from datetime import datetime, timedelta, timezone

import httpx

from db import connect
from gkg_archive import collect_archive


POLL_SECONDS = 1800
ARTICLE_LIMIT = 100
ARCHIVE_DELAY_MINUTES = 30
LOCK_ID = 20463196


def latest_timestamp():
    now = datetime.now(timezone.utc)

    target = now - timedelta(
        minutes=ARCHIVE_DELAY_MINUTES
    )

    target = target.replace(
        minute=(target.minute // 15) * 15,
        second=0,
        microsecond=0
    )

    return target.strftime("%Y%m%d%H%M%S")


def collect_latest():
    timestamp = latest_timestamp()

    with connect() as db:

        locked = db.execute(
            "SELECT pg_try_advisory_lock(%s) AS acquired",
            (LOCK_ID,)
        ).fetchone()["acquired"]

        if not locked:
            return {"status": "locked"}

        try:
            return collect_archive(
                timestamp,
                limit=ARTICLE_LIMIT
            )

        finally:
            db.execute(
                "SELECT pg_advisory_unlock(%s)",
                (LOCK_ID,)
            )


async def poll_gdelt(stop: asyncio.Event):
    print("[GDELT] Scheduler started")

    while not stop.is_set():

        try:
            result = await asyncio.to_thread(
                collect_latest
            )

            print("[GDELT]", result)

        except httpx.HTTPStatusError as error:

            print("[GDELT] HTTP error:", error)

            if error.response.status_code == 429:
                print("[GDELT] Rate limit reached. Scheduler stopped.")
                return

        except Exception as error:
            print("[GDELT] Collection failed:", error)

        try:
            await asyncio.wait_for(
                stop.wait(),
                timeout=POLL_SECONDS
            )

        except asyncio.TimeoutError:
            pass

    print("[GDELT] Scheduler stopped")


if __name__ == "__main__":

    parser = argparse.ArgumentParser()

    parser.add_argument(
        "--once",
        action="store_true"
    )

    args = parser.parse_args()

    try:
        if args.once:
            print(collect_latest())

        else:
            asyncio.run(
                poll_gdelt(asyncio.Event())
            )

    except KeyboardInterrupt:
        print("\n[GDELT] Stopped")