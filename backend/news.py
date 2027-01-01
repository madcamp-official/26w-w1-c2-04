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