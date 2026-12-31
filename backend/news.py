"""RSS/Atom collection; never downloads article bodies or follows article links."""
import asyncio
import logging
import re
from datetime import datetime, timezone
from email.utils import parsedate_to_datetime
from html import unescape
from urllib.parse import urlsplit, urlunsplit, parse_qsl, urlencode
from uuid import uuid4

import httpx
from defusedxml import ElementTree

from config import NEWS_RSS_URLS, NEWS_POLL_SECONDS
from db import connect
from news_locations import locate

logger = logging.getLogger(__name__)
MAX_FEED_BYTES = 2 * 1024 * 1024
COOLDOWN_SECONDS = 300
ATOM = '{http://www.w3.org/2005/Atom}'


def plain_text(value: str) -> str:
    return ' '.join(re.sub(r'<[^>]*>', ' ', unescape(value)).split())


def article_url(value: str) -> str | None:
    try:
        parts = urlsplit(value.strip())
        if (parts.scheme not in ('http', 'https') or not parts.hostname
                or parts.username or parts.password or len(value) > 4000):
            return None
        # Preserve functional query parameters; strip common tracking parameters.
        query = urlencode([(k, v) for k, v in parse_qsl(parts.query, keep_blank_values=True)
                           if not k.lower().startswith('utm_')
                           and k.lower() not in ('fbclid', 'gclid')])
        return urlunsplit((parts.scheme, parts.netloc.lower(), parts.path, query, ''))
    except ValueError:
        return None


def parse_date(value: str) -> datetime | None:
    try:
        result = parsedate_to_datetime(value)
    except (ValueError, TypeError, OverflowError):
        try:
            result = datetime.fromisoformat(value.replace('Z', '+00:00'))
        except (ValueError, TypeError, OverflowError):
            return None
    if result.tzinfo is None:
        result = result.replace(tzinfo=timezone.utc)
    return result.astimezone(timezone.utc)


def parse_feed(data: bytes) -> tuple[list[dict], int]:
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
    publisher = plain_text(channel.findtext(prefix + 'title', default='News'))[:200] or 'News'
    articles, skipped = [], 0
    for item in list(channel.findall(prefix + ('entry' if is_atom else 'item')))[:500]:
        def text(tag):
            return item.findtext(prefix + tag, default='')
        title = plain_text(text('title'))[:1000]
        if is_atom:
            link = next((node.get('href', '') for node in item.findall(ATOM + 'link')
                         if node.get('rel', 'alternate') == 'alternate'), '')
        else:
            link = text('link')
        url = article_url(link)
        summary = plain_text(text('summary') or text('description'))
        # A reporter's dateline is not the event location (e.g. Seoul desk).
        summary = re.sub(r'^\([^)]*=[^)]*\)\s*', '', summary)
        location = locate(title, summary)
        if not title or not url or location is None:
            skipped += 1
            continue
        source = plain_text(text('source')) or publisher
        articles.append({
            'url': url, 'title': title, 'publisher': source[:200],
            'published_at': parse_date(text('published') or text('pubDate') or text('updated')),
            'location_id': location.id, 'location_name': location.name,
            'location_kind': location.kind, 'country_code': location.country_code,
            'latitude': location.latitude, 'longitude': location.longitude,
        })
    return articles, skipped


def fetch_feed(client: httpx.Client, url: str) -> bytes:
    # URLs are configured by the operator, never supplied in an API request.
    with client.stream('GET', url) as response:
        response.raise_for_status()
        chunks, size = [], 0
        for chunk in response.iter_bytes():
            size += len(chunk)
            if size > MAX_FEED_BYTES:
                raise ValueError('Feed exceeds size limit')
            chunks.append(chunk)
        return b''.join(chunks)


def collect_news() -> dict:
    result = dict(status='ok', feeds_succeeded=0, feeds_failed=0, inserted=0, skipped=0)
    with connect() as db, db.transaction():
        # Prevent overlapping refreshes across processes and enforce a shared cooldown.
        if not db.execute('SELECT pg_try_advisory_xact_lock(20463196) AS locked').fetchone()['locked']:
            return {**result, 'status': 'busy'}
        state = db.execute('SELECT attempted_at FROM history_app.news_crawl_state WHERE singleton').fetchone()
        if state and (datetime.now(timezone.utc) - state['attempted_at']).total_seconds() < COOLDOWN_SECONDS:
            return {**result, 'status': 'cooldown'}
        db.execute('''INSERT INTO history_app.news_crawl_state(singleton,attempted_at)
                      VALUES (TRUE,now()) ON CONFLICT (singleton)
                      DO UPDATE SET attempted_at=excluded.attempted_at''')
        with httpx.Client(timeout=10, follow_redirects=True, max_redirects=5,
                          headers={'User-Agent': 'WorldNewsMap/1.0 (RSS reader)'}) as client:
            for url in NEWS_RSS_URLS:
                try:
                    articles, skipped = parse_feed(fetch_feed(client, url))
                except Exception as exc:
                    # A broken source must not prevent other feeds from being collected.
                    logger.warning('News feed failed (%s)', type(exc).__name__)
                    result['feeds_failed'] += 1
                    continue
                result['feeds_succeeded'] += 1
                result['skipped'] += skipped
                for article in articles:
                    inserted = db.execute('''INSERT INTO history_app.news_articles
                        (id,url,title,publisher,published_at,location_id,location_name,
                         location_kind,country_code,latitude,longitude)
                        VALUES (%(id)s,%(url)s,%(title)s,%(publisher)s,%(published_at)s,
                                %(location_id)s,%(location_name)s,%(location_kind)s,
                                %(country_code)s,%(latitude)s,%(longitude)s)
                        ON CONFLICT (url) DO NOTHING''', {'id': uuid4(), **article})
                    result['inserted'] += inserted.rowcount
        if result['feeds_failed']:
            result['status'] = 'partial' if result['feeds_succeeded'] else 'failed'
    return result


async def poll_news(stop: asyncio.Event) -> None:
    while not stop.is_set():
        try:
            result = await asyncio.to_thread(collect_news)
            logger.info('News collection: %s', result)
        except Exception:
            logger.exception('News collection failed')
        try:
            await asyncio.wait_for(stop.wait(), timeout=NEWS_POLL_SECONDS)
        except TimeoutError:
            pass
