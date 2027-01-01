import asyncio
import logging
import os
import re

from datetime import datetime, timezone
from email.utils import parsedate_to_datetime
from html import unescape
from urllib.parse import (
    urlsplit, urlunsplit, parse_qsl, urlencode
)

import httpx
from defusedxml import ElementTree

from config import NEWS_RSS_URLS, NEWS_POLL_SECONDS
from db import connect
from news_locations import locate_all
from news_categories import classify_category
from pipeline import save_article, source_language


logger = logging.getLogger(__name__)

MAX_FEED_BYTES = 2 * 1024 * 1024
COOLDOWN_SECONDS = 300
RSS_LOCK_ID = 20463197
ATOM = "{http://www.w3.org/2005/Atom}"

ALLOWED_SUMMARY_FEEDS = {
    x.strip()
    for x in os.getenv(
        "NEWS_SUMMARY_ALLOWED_FEEDS", ""
    ).split(",")
    if x.strip()
}


def plain_text(value):
    return " ".join(
        re.sub(
            r"<[^>]*>", " ",
            unescape(value or "")
        ).split()
    )


def article_url(value):

    try:

        p = urlsplit(value.strip())

        if (
            p.scheme not in ("http", "https")
            or not p.hostname
            or p.username
            or p.password
            or len(value) > 4000
        ):
            return None

        query = urlencode([
            (k, v)
            for k, v in parse_qsl(
                p.query,
                keep_blank_values=True
            )
            if not k.lower().startswith("utm_")
            and k.lower() not in ("fbclid", "gclid")
        ])

        return urlunsplit((
            p.scheme,
            p.netloc.lower(),
            p.path,
            query,
            ""
        ))

    except (ValueError, AttributeError):
        return None


def parse_date(value):

    try:
        dt = parsedate_to_datetime(value)

    except (ValueError, TypeError, OverflowError):

        try:
            dt = datetime.fromisoformat(
                value.replace("Z", "+00:00")
            )
        except (ValueError, TypeError, OverflowError):
            return None

    if dt is None:
        return None

    return dt.replace(
        tzinfo=dt.tzinfo or timezone.utc
    ).astimezone(timezone.utc)


def make_summary(text, allowed):

    if not text or not allowed:
        return None

    return (
        text
        if len(text) <= 240
        else text[:239].rstrip() + "…"
    )


def parse_feed(data, allow_summary=False):

    if len(data) > MAX_FEED_BYTES:
        raise ValueError("Feed exceeds size limit")

    root = ElementTree.fromstring(data)
    atom = root.tag == ATOM + "feed"

    if not atom and root.tag != "rss":
        raise ValueError("Unsupported feed")

    channel = root if atom else root.find("channel")

    if channel is None:
        raise ValueError("Missing channel")

    pre = ATOM if atom else ""

    publisher = plain_text(
        channel.findtext(pre + "title", default="News")
    )[:200] or "News"

    lang = (
        channel.findtext("language", default="")
        or channel.get(
            "{http://www.w3.org/XML/1998/namespace}lang",
            ""
        )
    )

    articles = []
    skipped = 0

    for item in channel.findall(
        pre + ("entry" if atom else "item")
    ):

        def text(tag):
            return item.findtext(pre + tag, default="")

        title = plain_text(text("title"))[:1000]

        if atom:

            link = next((
                n.get("href", "")
                for n in item.findall(ATOM + "link")
                if n.get("rel", "alternate") == "alternate"
            ), "")

        else:
            link = text("link")

        url = article_url(link)

        if not title or not url:
            skipped += 1
            continue

        description = re.sub(
            r"^\([^)]*=[^)]*\)\s*",
            "",
            plain_text(
                text("summary") or text("description")
            )
        )

        articles.append({
            "url": url,
            "title": title,
            "publisher": (
                plain_text(text("source")) or publisher
            )[:200],

            "summary": make_summary(
                description, allow_summary
            ),

            "source_language": source_language(
                title,
                item.get(
                    "{http://www.w3.org/XML/1998/namespace}lang",
                    lang
                )
            ),

            "published_at": parse_date(
                text("published")
                or text("pubDate")
                or text("updated")
            ),

            "category": classify_category(
                title, description
            ),

            "locations": locate_all(
                title, description
            )
        })

    return articles, skipped


def fetch_feed(client, url):

    chunks = []
    size = 0

    with client.stream("GET", url) as response:

        response.raise_for_status()

        for chunk in response.iter_bytes():

            size += len(chunk)

            if size > MAX_FEED_BYTES:
                raise ValueError("Feed exceeds size limit")

            chunks.append(chunk)

    return b"".join(chunks)


def collect_news():

    result = dict(
        status="ok",
        feeds_succeeded=0,
        feeds_failed=0,
        inserted=0,
        duplicates=0,
        skipped=0,
        foreign=0,
        without_location=0
    )

    with connect() as db:

        if not db.execute(
            "SELECT pg_try_advisory_lock(%s) AS locked",
            (RSS_LOCK_ID,)
        ).fetchone()["locked"]:

            return {**result, "status": "busy"}

        try:

            state = db.execute("""
                SELECT attempted_at
                FROM newsmap_app.news_crawl_state
                WHERE source = 'rss'
            """).fetchone()

            if state and (
                datetime.now(timezone.utc)
                - state["attempted_at"]
            ).total_seconds() < COOLDOWN_SECONDS:

                return {**result, "status": "cooldown"}

            db.execute("""
                INSERT INTO newsmap_app.news_crawl_state (
                    source, attempted_at, status
                )
                VALUES ('rss', NOW(), 'running')

                ON CONFLICT (source) DO UPDATE SET
                    attempted_at = NOW(),
                    status = 'running'
            """)

            with httpx.Client(
                timeout=15,
                follow_redirects=True,
                max_redirects=5,
                headers={
                    "User-Agent": "NewsMap/1.0 RSS reader"
                }
            ) as client:

                for url in NEWS_RSS_URLS:

                    try:

                        articles, skipped = parse_feed(
                            fetch_feed(client, url),
                            url in ALLOWED_SUMMARY_FEEDS
                        )

                        counts = dict(
                            inserted=0,
                            duplicates=0,
                            skipped=skipped,
                            foreign=0,
                            without_location=0
                        )

                        with db.transaction():

                            for article in articles:

                                if (
                                    article["source_language"]
                                    != "kor"
                                ):
                                    counts["foreign"] += 1
                                    continue

                                if not article["locations"]:
                                    counts["without_location"] += 1

                                inserted = save_article(
                                    db, article, "rss"
                                )

                                key = (
                                    "inserted" if inserted
                                    else "duplicates"
                                )

                                counts[key] += 1

                        result["feeds_succeeded"] += 1

                        for key, value in counts.items():
                            result[key] += value

                    except Exception as exc:

                        logger.warning(
                            "RSS failed: %s",
                            type(exc).__name__
                        )

                        result["feeds_failed"] += 1

            result["status"] = (
                "failed"
                if not result["feeds_succeeded"]
                else "partial"
                if result["feeds_failed"]
                else "ok"
            )

            db.execute("""
                UPDATE newsmap_app.news_crawl_state
                SET
                    status = %s,

                    succeeded_at = CASE
                        WHEN %s THEN NOW()
                        ELSE succeeded_at
                    END

                WHERE source = 'rss'

            """, (
                result["status"],
                result["feeds_succeeded"] > 0
            ))

        finally:

            db.execute(
                "SELECT pg_advisory_unlock(%s)",
                (RSS_LOCK_ID,)
            )

    return result


async def poll_news(stop):

    if not NEWS_POLL_SECONDS:
        return

    while not stop.is_set():

        delay = NEWS_POLL_SECONDS

        try:

            result = await asyncio.to_thread(
                collect_news
            )

            print("[RSS]", result, flush=True)

            if result["status"] in ("failed", "partial"):
                delay = 300

        except Exception:

            logger.exception("RSS collection failed")
            delay = 300

        try:

            await asyncio.wait_for(
                stop.wait(),
                timeout=delay
            )

        except asyncio.TimeoutError:
            pass