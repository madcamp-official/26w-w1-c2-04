import asyncio

from config import NEWS_POLL_SECONDS, GDELT_ENABLED
from db import init_db
from news import poll_news
from gdelt_scheduler import poll_gdelt


async def main():

    init_db()

    stop = asyncio.Event()
    tasks = []

    if NEWS_POLL_SECONDS:

        tasks.append(
            asyncio.create_task(poll_news(stop))
        )

    if GDELT_ENABLED:

        tasks.append(
            asyncio.create_task(poll_gdelt(stop))
        )

    if not tasks:

        print("All collectors disabled")

        return

    try:

        await asyncio.gather(*tasks)

    finally:

        stop.set()


if __name__ == "__main__":

    try:

        asyncio.run(main())

    except KeyboardInterrupt:

        print("Collector stopped")