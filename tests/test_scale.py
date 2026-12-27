"""A long story must stay quick to open and must not send what the screen does not show."""

import json
import tempfile
import time
import unittest
from pathlib import Path

from benchmarks.world import ASSERTIONS, CHAPTERS, ENTITIES, build
from codex.db import migrate
from codex.knowledge import load
from codex.web.api import create_app


class LargeWorld(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        folder = tempfile.TemporaryDirectory()
        cls.addClassCleanup(folder.cleanup)
        cls.path = Path(folder.name) / "large.db"
        migrate(cls.path)
        cls.fiction = build(cls.path, body_words=400)
        cls.http = create_app(cls.path).test_client()

    def get(self, query):
        """(seconds, response text). The limits are ten times what is usual, to catch only real regressions."""
        start = time.perf_counter()
        response = self.http.get(f"/api/fictions/{self.fiction}{query}")
        self.assertEqual(response.status_code, 200)
        return time.perf_counter() - start, response.text

    def test_it_is_as_large_as_promised(self):
        world = load(self.path, self.fiction)
        records = {a["id"] for e in world["entries"] for a in e["history"]}
        self.assertEqual((len(world["chapters"]), len(records)), (CHAPTERS, ASSERTIONS))
        self.assertEqual(len(world["entries"]) + sum(len(e["merged_ids"]) for e in world["entries"]), ENTITIES)

    def test_every_screen_answers_quickly(self):
        entry = json.loads(self.get("/world")[1])["entries"][0]["id"]
        for query, seconds, kilobytes in (
                ("/world", 1.5, 300), ("/world?view=refresher", 1.5, 400), (f"/world?view=entry&id={entry}", 1.5, 400),
                ("/world?view=relationships", 1.5, 1200), ("/world?view=timeline&all=1", 1.5, 1300),
                ("/world?view=chapter&id=300", 1.5, 300), ("/world?view=review", 3, 400), ("/search?q=bram", 2, 50),
                ("/chapters/450/request", 1.5, 1200)):
            with self.subTest(query):
                took, text = self.get(query)
                self.assertLess(took, seconds)
                self.assertLess(len(text) / 1024, kilobytes)

    def test_chapter_text_is_sent_only_for_the_chapter_asked_for(self):
        body = json.loads(self.get("/world?view=chapter&id=300")[1])["view"]["body"]
        self.assertGreater(len(body), 1000)
        for query in ("/world", "/world?view=refresher", "/world?view=chapter&id=299", "/world?view=review"):
            self.assertNotIn(body[:200], self.get(query)[1])


if __name__ == "__main__":
    unittest.main()
