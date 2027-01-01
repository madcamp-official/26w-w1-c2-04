import argparse
import asyncio

from datetime import datetime, time, timedelta, timezone

from db import connect, init_db
from gkg_archive import collect_archive
from config import (
    GDELT_FILES_PER_CYCLE,
    GDELT_REQUEST_GAP
)


KST = timezone(timedelta(hours=9))

POLL_SECONDS = 900
ARCHIVE_DELAY_MINUTES = 30

MAX_FILES_PER_CYCLE = GDELT_FILES_PER_CYCLE
REQUEST_GAP_SECONDS = GDELT_REQUEST_GAP


def latest_archive(now=None):

    now = now or datetime.now(timezone.utc)

    target = (
        now.astimezone(timezone.utc)
        - timedelta(minutes=ARCHIVE_DELAY_MINUTES)
    )

    return target.replace(
        minute=(target.minute // 15) * 15,
        second=0,
        microsecond=0
    )


def pending_archives(days=30, now=None):

    now = now or datetime.now(timezone.utc)

    today = now.astimezone(KST).date()

    start = datetime.combine(
        today - timedelta(days=days - 1),
        time.min,
        KST
    ).astimezone(timezone.utc)

    end = latest_archive(now)

    if start > end:
        return []

    with connect() as db:

        done = {
            row["archive_at"]

            for row in db.execute("""
                SELECT archive_at

                FROM newsmap_app.gdelt_batches

                WHERE file_kind = 'translation'
                  AND archive_at BETWEEN %s AND %s

                  AND (
                      status = 'completed'
                      OR next_retry_at > NOW()
                  )

            """, (start, end)).fetchall()
        }

    candidates = []

    cursor = start

    while cursor <= end:

        if cursor not in done:
            candidates.append(cursor)

        cursor += timedelta(minutes=15)

    if end in candidates:

        candidates.remove(end)
        candidates.insert(0, end)

    return [
        value.strftime("%Y%m%d%H%M%S")
        for value in candidates
    ]


async def wait_or_stop(stop, seconds):

    try:

        await asyncio.wait_for(
            stop.wait(),
            timeout=seconds
        )

    except asyncio.TimeoutError:
        pass


async def poll_gdelt(stop):

    print("[GDELT] Scheduler started")

    while not stop.is_set():

        try:

            candidates = await asyncio.to_thread(
                pending_archives, 30
            )

            for timestamp in candidates[:MAX_FILES_PER_CYCLE]:

                if stop.is_set():
                    break

                result = await asyncio.to_thread(
                    collect_archive,
                    timestamp
                )

                print("[GDELT]", result, flush=True)

                if result["status"] in (
                    "rate_limited", "busy"
                ):
                    break

                await wait_or_stop(
                    stop,
                    REQUEST_GAP_SECONDS
                )

        except Exception as error:

            print(
                "[GDELT] Scheduler error:",
                type(error).__name__
            )

        await wait_or_stop(stop, POLL_SECONDS)


if __name__ == "__main__":

    parser = argparse.ArgumentParser()
    parser.add_argument("--once", action="store_true")
    args = parser.parse_args()

    init_db()

    try:

        if args.once:

            print(
                collect_archive(
                    latest_archive().strftime("%Y%m%d%H%M%S")
                )
            )

        else:

            asyncio.run(
                poll_gdelt(asyncio.Event())
            )

    except KeyboardInterrupt:
        print("[GDELT] Stopped")