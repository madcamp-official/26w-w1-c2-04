import gzip
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from fastapi.testclient import TestClient

from app.main import app

client = TestClient(app)


class MapTileTest(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        tile = Path(folder.name) / "1" / "0" / "1.mvt.gz"
        tile.parent.mkdir(parents=True)
        tile.write_bytes(gzip.compress(b"tile"))
        patcher = patch("app.main.MAP_TILES", Path(folder.name))
        patcher.start()
        self.addCleanup(patcher.stop)

    def test_browser_gets_the_unzipped_tile(self):
        response = client.get("/tiles/1/0/1")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.headers["content-encoding"], "gzip")
        self.assertEqual(response.content, b"tile")

    def test_missing_tile_is_404(self):
        response = client.get("/tiles/1/1/1")
        self.assertEqual(response.status_code, 404)
        self.assertEqual(response.json()["error"]["code"], "NOT_FOUND")
