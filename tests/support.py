import tempfile
import unittest
from pathlib import Path

from codex import authoring, library, proposals
from codex.db import connect, migrate
from codex.knowledge import load


class WorldCase(unittest.TestCase):
    """Each test gets its own database file and one fiction read to chapter 100."""

    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.path = Path(folder.name) / "test.db"
        migrate(self.path)
        self.conn = connect(self.path)
        self.addCleanup(self.conn.close)
        with self.conn:
            self.fiction = library.create_fiction(self.conn, {"title": "Test", "current_chapter": 100})

    def entry(self, name, chapter, kind="character", fiction=None, **extra):
        with self.conn:
            return authoring.create_entry(self.conn, fiction or self.fiction, {
                "name": name, "introduced_in": chapter, "kind": kind, **extra})

    def add(self, kind, subject, chapter, links=(), **extra):
        with self.conn:
            return authoring.add_assertion(self.conn, self.fiction, {
                "kind": kind, "subject_id": subject, "known_from": chapter, "links": links, **extra})

    def fact(self, subject, label, value, chapter, **extra):
        return self.add("fact", subject, chapter, predicate=label, value=value, **extra)

    def at(self, chapter=None, fiction=None):
        return load(self.path, fiction or self.fiction, chapter)


def full_batches(path, fiction, chapter=None):
    """Every batch in full, newest chapter first. The app itself loads one at a time."""
    queue = proposals.load_queue(path, fiction, chapter)
    return [proposals.load_queue(path, fiction, chapter, b["id"])["batch"] for b in queue["batches"][::-1]]


def find(world, name):
    return next((e for e in world["entries"] if e["name"] == name), None)
