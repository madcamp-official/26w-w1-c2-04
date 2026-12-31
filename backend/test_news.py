"""Offline behavior tests. No live database, feeds or app lifespan are used."""
import os
import unittest
from datetime import datetime, timezone
from unittest.mock import patch, MagicMock
from uuid import uuid4

os.environ['JWT_SECRET'] = 'unit-test-secret-key-that-is-at-least-32-bytes'
os.environ['DATABASE_URL'] = 'postgresql://unused:unused@localhost/unused_test'
os.environ['NEWS_POLL_SECONDS'] = '0'

from fastapi import HTTPException
from fastapi.testclient import TestClient
from defusedxml.common import DefusedXmlException
from main import app
from db import get_db
from security import current_user
from news import article_url, parse_date, parse_feed, plain_text, fetch_feed, MAX_FEED_BYTES
from news_locations import locate


def rss(items):
    return ('<rss><channel><title>Test News</title>' + items + '</channel></rss>').encode()


class FeedTests(unittest.TestCase):
    def test_rss_location_and_metadata(self):
        articles, skipped = parse_feed(rss('''<item><title>Tokyo hosts a new science fair</title>
            <link>https://example.com/science?utm_source=test</link>
            <pubDate>Thu, 31 Dec 2026 01:00:00 GMT</pubDate></item>'''))
        self.assertEqual((len(articles), skipped), (1, 0))
        self.assertEqual(articles[0]['location_id'], 'tokyo')
        self.assertEqual(articles[0]['url'], 'https://example.com/science')
        self.assertEqual(articles[0]['published_at'].tzinfo, timezone.utc)

    def test_atom_and_missing_date(self):
        articles, _ = parse_feed(b'''<feed xmlns="http://www.w3.org/2005/Atom">
          <title>Test</title><entry><title>London opens a library</title>
          <link rel="self" href="https://example.com/feed/1"/>
          <link href="https://example.com/1"/></entry></feed>''')
        self.assertEqual(articles[0]['location_id'], 'london')
        self.assertIsNone(articles[0]['published_at'])

    def test_unknown_ambiguous_and_unsafe_items_skipped(self):
        items = ''.join(f'<item><title>{title}</title><link>{url}</link></item>' for title, url in [
            ('No location mentioned', 'https://example.com/1'),
            ('France and Germany hold talks', 'https://example.com/2'),
            ('Tokyo opens a park', 'javascript:alert(1)'),
        ])
        self.assertEqual(parse_feed(rss(items)), ([], 3))

    def test_publisher_dateline_not_event_location(self):
        articles, skipped = parse_feed(rss('''<item><title>A new discovery announced</title>
            <description>(서울=연합뉴스) 기자 = Details with no location.</description>
            <link>https://example.com/1</link></item>'''))
        self.assertEqual((articles, skipped), ([], 1))

    def test_xml_entities_rejected(self):
        with self.assertRaises(DefusedXmlException):
            parse_feed(b'<!DOCTYPE rss [<!ENTITY x "bad">]><rss><channel><title>&x;</title></channel></rss>')

    def test_non_feed_and_oversized_rejected(self):
        for data in (b'<html/>', b' ' * (MAX_FEED_BYTES + 1)):
            with self.assertRaises(ValueError):
                parse_feed(data)

    def test_location_priority_and_boundaries(self):
        self.assertEqual(locate('Paris hosts a fair', 'Germany and Japan attend').id, 'paris')
        self.assertEqual(locate('인도네시아에서 회의 개최').id, 'ID')
        self.assertIsNone(locate('파리바의 연구 결과'))
        self.assertIsNone(locate('This helps us learn'))
        self.assertIsNone(locate('London and Paris open libraries'))
        self.assertEqual(locate('미국은 새 계획을 발표했다').id, 'US')

    def test_dates_and_plain_text(self):
        self.assertIsNone(parse_date('invalid'))
        self.assertEqual(parse_date('2026-12-31T12:00:00+09:00').hour, 3)
        self.assertEqual(plain_text('&lt;b&gt;Hello&lt;/b&gt; &amp; World'), 'Hello & World')

    def test_link_validation_and_identity(self):
        self.assertIsNone(article_url('https://name:password@example.com/a'))
        self.assertIsNone(article_url('file:///etc/passwd'))
        self.assertEqual(article_url('https://EXAMPLE.com/a?id=2&utm_source=rss#top'),
                         'https://example.com/a?id=2')

    def test_download_limit(self):
        client = MagicMock()
        response = client.stream.return_value.__enter__.return_value
        response.iter_bytes.return_value = [b'x' * MAX_FEED_BYTES, b'x']
        with self.assertRaises(ValueError):
            fetch_feed(client, 'https://example.com/rss')


class ApiTests(unittest.TestCase):
    def setUp(self):
        self.db = MagicMock()
        self.map_id = uuid4()
        self.user_id = uuid4()
        app.dependency_overrides[get_db] = lambda: self.db
        app.dependency_overrides[current_user] = lambda: {'id': self.user_id}
        self.client = TestClient(app)
        self.path = f'/api/maps/{self.map_id}/news'
        self.summary = patch('routers.news.map_summary', return_value={'role': 'member'})
        self.summary.start()

    def tearDown(self):
        self.summary.stop()
        app.dependency_overrides.clear()
        self.client.close()

    def test_anonymous_denied(self):
        app.dependency_overrides.pop(current_user)
        self.assertEqual(self.client.get(self.path).status_code, 401)

    def test_outsider_denied(self):
        with patch('routers.news.map_summary', side_effect=HTTPException(404, 'missing')):
            self.assertEqual(self.client.get(self.path).status_code, 404)
            self.assertEqual(self.client.get(self.path + '/locations').status_code, 404)

    def test_invalid_filters(self):
        for params in ({'west': 1}, {'west': 1, 'east': 2, 'south': 30, 'north': 20},
                       {'limit': 201}, {'latitude': 99, 'south': 99},
                       {'country_code': 'us'}, {'since': '2026-12-31T00:00:00'}):
            self.assertEqual(self.client.get(self.path, params=params).status_code, 422, params)

    def test_global_and_dateline_viewports(self):
        self.db.execute.return_value.fetchall.return_value = []
        for params in ({}, {'west': 170, 'east': -170, 'south': -45, 'north': 45}):
            response = self.client.get(self.path, params=params)
            self.assertEqual(response.status_code, 200, response.text)
            self.assertEqual(response.json()['items'], [])

    def test_serialization_pagination(self):
        row = dict(id=uuid4(), title='Test title', url='https://example.com/1', publisher='Test',
                   published_at=None, collected_at=datetime.now(timezone.utc),
                   location_id='tokyo', location_name='도쿄', location_kind='city',
                   country_code='JP', latitude=35.6762, longitude=139.6503)
        self.db.execute.return_value.fetchall.return_value = [row, row]
        response = self.client.get(self.path, params={'limit': 1}).json()
        self.assertEqual(len(response['items']), 1)
        self.assertTrue(response['has_more'])
        self.assertEqual(response['items'][0]['location_accuracy'], 'representative')

    def test_refresh_owner_only(self):
        with patch('routers.news.require_owner', side_effect=HTTPException(403, 'owner only')), \
                patch('routers.news.collect_news') as collect:
            self.assertEqual(self.client.post(self.path + '/refresh').status_code, 403)
            collect.assert_not_called()

    def test_all_feeds_failure_and_partial_success(self):
        base = dict(feeds_succeeded=0, feeds_failed=2, inserted=0, skipped=0)
        with patch('routers.news.require_owner'), patch('routers.news.collect_news') as collect:
            collect.return_value = {**base, 'status': 'failed'}
            self.assertEqual(self.client.post(self.path + '/refresh').status_code, 502)
            collect.return_value = {**base, 'status': 'partial', 'feeds_succeeded': 1}
            self.assertEqual(self.client.post(self.path + '/refresh').json()['status'], 'partial')


if __name__ == '__main__':
    unittest.main()
