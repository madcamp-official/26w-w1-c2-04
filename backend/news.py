import asyncio
import logging
import os
import re

from datetime import datetime, timezone
from email.utils import parsedate_to_datetime
from html import unescape
from urllib.parse import (
    urlsplit,
    urlunsplit,
    parse_qsl,
    urlencode
)
from uuid import uuid4

import httpx
from defusedxml import ElementTree

from config import NEWS_RSS_URLS, NEWS_POLL_SECONDS
from db import connect
from news_locations import locate_all
from news_categories import classify_category


logger = logging.getLogger(__name__)

MAX_FEED_BYTES = 2 * 1024 * 1024
MAX_SUMMARY_LENGTH = 240
COOLDOWN_SECONDS = 300
RSS_LOCK_ID = 20463197

ATOM = '{http://www.w3.org/2005/Atom}'

ALLOWED_SUMMARY_FEEDS = {
    url.strip()
    for url in os.getenv(
        "NEWS_SUMMARY_ALLOWED_FEEDS",
        ""
    ).split(",")
    if url.strip()
}


def plain_text(value: str) -> str:

    return ' '.join(
        re.sub(
            r'<[^>]*>',
            ' ',
            unescape(value)
        ).split()
    )


def article_url(value: str) -> str | None:

    try:
        parts = urlsplit(value.strip())

        if (
            parts.scheme not in ('http', 'https')
            or not parts.hostname
            or parts.username
            or parts.password
            or len(value) > 4000
        ):
            return None

        query = urlencode([
            (k, v)
            for k, v in parse_qsl(
                parts.query,
                keep_blank_values=True
            )
            if not k.lower().startswith('utm_')
            and k.lower() not in ('fbclid', 'gclid')
        ])

        return urlunsplit((
            parts.scheme,
            parts.netloc.lower(),
            parts.path,
            query,
            ''
        ))

    except ValueError:
        return None


def parse_date(value: str) -> datetime | None:

    try:
        result = parsedate_to_datetime(value)

    except (ValueError, TypeError, OverflowError):
        try:
            result = datetime.fromisoformat(
                value.replace('Z', '+00:00')
            )

        except (ValueError, TypeError, OverflowError):
            return None

    if result is None:
        return None

    if result.tzinfo is None:
        result = result.replace(
            tzinfo=timezone.utc
        )

    return result.astimezone(timezone.utc)


def make_summary(description, allowed):

    if not description or not allowed:
        return None

    if len(description) <= MAX_SUMMARY_LENGTH:
        return description

    return (
        description[:MAX_SUMMARY_LENGTH - 1].rstrip()
        + "…"
    )


def parse_feed(
    data: bytes,
    allow_summary=False
) -> tuple[list[dict], int]:

    if len(data) > MAX_FEED_BYTES:
        raise ValueError('Feed exceeds size limit')

    root = ElementTree.fromstring(data)

    is_atom = root.tag == ATOM + 'feed'

    if not is_atom and root.tag != 'rss':
        raise ValueError('Unsupported feed format')

    channel = root if is_atom else root.find('channel')

    if channel is None:
        raise ValueError('Missing RSS channel')

    prefix = ATOM if is_atom else ''

    publisher = plain_text(
        channel.findtext(
            prefix + 'title',
            default='News'
        )
    )[:200] or 'News'

    articles = []
    skipped = 0

    items = channel.findall(
        prefix + ('entry' if is_atom else 'item')
    )

    for item in list(items)[:500]:

        def text(tag):

            return item.findtext(
                prefix + tag,
                default=''
            )

        title = plain_text(
            text('title')
        )[:1000]

        if is_atom:

            link = next((
                node.get('href', '')
                for node in item.findall(ATOM + 'link')
                if node.get('rel', 'alternate') == 'alternate'
            ), '')

        else:
            link = text('link')

        url = article_url(link)

        description = plain_text(
            text('summary')
            or text('description')
        )

        description = re.sub(
            r'^\([^)]*=[^)]*\)\s*',
            '',
            description
        )

        locations = locate_all(
            title,
            description
        )

        if not title or not url or not locations:
            skipped += 1
            continue

        category = classify_category(
            title,
            description
        )

        summary = make_summary(
            description,
            allow_summary
        )

        source = plain_text(
            text('source')
        ) or publisher

        articles.append({
            'url': url,
            'title': title,
            'summary': summary,
            'publisher': source[:200],
            'published_at': parse_date(
                text('published')
                or text('pubDate')
                or text('updated')
            ),
            'category': category,
            'locations': locations
        })

    return articles, skipped


def fetch_feed(client: httpx.Client, url: str) -> bytes:

    with client.stream('GET', url) as response:

        response.raise_for_status()

        chunks = []
        size = 0

        for chunk in response.iter_bytes():

            size += len(chunk)

            if size > MAX_FEED_BYTES:
                raise ValueError(
                    'Feed exceeds size limit'
                )

            chunks.append(chunk)

        return b''.join(chunks)


def collect_news() -> dict:

    result = {
        'status': 'ok',
        'feeds_succeeded': 0,
        'feeds_failed': 0,
        'inserted': 0,
        'skipped': 0
    }

    with connect() as db, db.transaction():

        locked = db.execute(
            """
            SELECT pg_try_advisory_xact_lock(%s)
                AS locked
            """,
            (RSS_LOCK_ID,)
        ).fetchone()['locked']

        if not locked:
            return {**result, 'status': 'busy'}

        state = db.execute("""
            SELECT attempted_at
            FROM newsmap_app.news_crawl_state
            WHERE source = 'rss'
        """).fetchone()

        if state and (
            datetime.now(timezone.utc)
            - state['attempted_at']
        ).total_seconds() < COOLDOWN_SECONDS:

            return {**result, 'status': 'cooldown'}

        db.execute("""
            INSERT INTO newsmap_app.news_crawl_state (
                source,
                attempted_at,
                status
            )
            VALUES ('rss', NOW(), 'running')
            ON CONFLICT (source)
            DO UPDATE SET
                attempted_at = NOW(),
                status = 'running'
        """)

        with httpx.Client(
            timeout=10,
            follow_redirects=True,
            max_redirects=5,
            headers={
                'User-Agent': 'WorldNewsMap/1.0 (RSS reader)'
            }
        ) as client:

            for url in NEWS_RSS_URLS:

                try:
                    articles, skipped = parse_feed(
                        fetch_feed(client, url),
                        allow_summary=(
                            url in ALLOWED_SUMMARY_FEEDS
                        )
                    )

                except Exception as exc:

                    logger.warning(
                        'News feed failed (%s)',
                        type(exc).__name__
                    )

                    result['feeds_failed'] += 1
                    continue

                result['feeds_succeeded'] += 1
                result['skipped'] += skipped

                for article in articles:

                    row = db.execute("""
                        INSERT INTO newsmap_app.news_articles (
                            id,
                            url,
                            title,
                            summary,
                            publisher,
                            published_at,
                            category,
                            ingestion_source
                        )
                        VALUES (
                            %s, %s, %s, %s,
                            %s, %s, %s, 'rss'
                        )
                        ON CONFLICT (url) DO NOTHING
                        RETURNING id
                    """, (
                        uuid4(),
                        article['url'],
                        article['title'],
                        article['summary'],
                        article['publisher'],
                        article['published_at'],
                        article['category']
                    )).fetchone()

                    if row:
                        result['inserted'] += 1

                    else:

                        row = db.execute("""
                            SELECT id
                            FROM newsmap_app.news_articles
                            WHERE url = %s
                        """, (
                            article['url'],
                        )).fetchone()

                        db.execute("""
                            UPDATE newsmap_app.news_articles

                            SET summary = COALESCE(
                                    summary, %s
                                ),

                                published_at = COALESCE(
                                    published_at, %s
                                ),

                                category = CASE
                                    WHEN category IS NULL
                                        OR btrim(category) = ''
                                        OR category = 'other'
                                        OR (
                                            ingestion_source = 'rss'
                                            AND %s <> 'other'
                                        )
                                    THEN %s
                                    ELSE category
                                END

                            WHERE id = %s
                        """, (
                            article['summary'],
                            article['published_at'],
                            article['category'],
                            article['category'],
                            row['id']
                        ))

                    for loc in article['locations']:

                        db.execute("""
                            INSERT INTO newsmap_app.article_locations (
                                article_id,
                                location_id,
                                location_name,
                                location_kind,
                                country_code,
                                latitude,
                                longitude,
                                admin1_code
                            )
                            VALUES (
                                %s,%s,%s,%s,
                                %s,%s,%s,%s
                            )

                            ON CONFLICT (
                                article_id,
                                location_id
                            )
                            DO UPDATE SET
                                admin1_code = EXCLUDED.admin1_code
                        """, (
                            row['id'],
                            loc.id,
                            loc.name,
                            loc.kind,
                            loc.country_code,
                            loc.latitude,
                            loc.longitude,
                            loc.admin1_code
                        ))

        if not result['feeds_succeeded']:
            result['status'] = 'failed'

        elif result['feeds_failed']:
            result['status'] = 'partial'

        db.execute("""
            UPDATE newsmap_app.news_crawl_state

            SET status = %s,

                succeeded_at = CASE
                    WHEN %s THEN NOW()
                    ELSE succeeded_at
                END

            WHERE source = 'rss'
        """, (
            result['status'],
            result['feeds_succeeded'] > 0
        ))

    return result


async def poll_news(stop: asyncio.Event) -> None:

    while not stop.is_set():

        try:
            result = await asyncio.to_thread(
                collect_news
            )

            logger.info(
                'News collection: %s',
                result
            )

        except Exception:
            logger.exception(
                'News collection failed'
            )

        try:
            await asyncio.wait_for(
                stop.wait(),
                timeout=NEWS_POLL_SECONDS
            )

        except TimeoutError:
            pass