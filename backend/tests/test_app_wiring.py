"""지도와 기존 인증·기사 API가 같은 서버에서 노출되는지 확인한다. DB 접속 없음."""
import unittest
from unittest.mock import patch

from fastapi.testclient import TestClient
from app.main import app


class AppWiringTest(unittest.TestCase):
    def test_existing_routes_share_one_entrypoint(self):
        spec = TestClient(app).get('/openapi.json').json()
        for path in ('/api/map', '/api/dates', '/api/news', '/api/auth/login',
                     '/api/auth/signup', '/api/auth/google', '/api/bookmarks'):
            self.assertIn(path, spec['paths'])
        self.assertEqual(spec['components']['schemas']['SignupInput']['properties']['password']['minLength'], 8)

    def test_google_config_only_exposes_public_client_id(self):
        with patch('app.main.GOOGLE_CLIENT_ID', 'public-client-id'):
            self.assertEqual(TestClient(app).get('/api/auth/config').json(),
                             {'google_client_id': 'public-client-id'})

    def test_unconfigured_google_is_explicit(self):
        with patch('app.main.GOOGLE_CLIENT_ID', ''):
            self.assertEqual(TestClient(app).get('/api/auth/config').json(),
                             {'google_client_id': None})
