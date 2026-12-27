"""Backups, restoring, and upgrading a database written by the previous release."""

import sqlite3
import tempfile
import threading
import unittest
from contextlib import closing
from pathlib import Path
from unittest import mock

from codex import backup, db, library, proposals
from codex.db import connect, migrate
from codex.knowledge import load
from tests.support import WorldCase, find

V1 = Path(__file__).with_name("fixtures") / "v1.sql"
V1_TABLES = ("fictions", "reading_sessions", "chapters", "entities", "assertions", "assertion_links", "notes")


def contents(path, tables=V1_TABLES):
    """Rows of the version 1 columns only, so versions can be compared."""
    with closing(sqlite3.connect(":memory:")) as old:
        old.executescript((Path(db.__file__).with_name("schema.sql")).read_text(encoding="utf-8"))
        columns = {t: [r[1] for r in old.execute(f"PRAGMA table_info({t})")] for t in tables}
    with closing(sqlite3.connect(path)) as conn:
        return {t: conn.execute(f"SELECT {', '.join(columns[t])} FROM {t} ORDER BY 1, 2").fetchall()
                for t in tables}


class Migration(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.path = Path(folder.name) / "old.db"
        with closing(sqlite3.connect(self.path)) as conn:
            conn.executescript(V1.read_text(encoding="utf-8"))

    def test_upgrade_keeps_everything(self):
        before = contents(self.path)
        self.assertTrue(all(before.values()))
        migrate(self.path)
        self.assertEqual(contents(self.path), before)
        self.assertEqual(backup.inspect(self.path), len(db.MIGRATIONS))
        self.assertEqual(find(load(self.path, 1, 12), "Corin Halloran")["aliases"], ["Corin Vale", "The Heron"])
        self.assertIsNotNone(find(load(self.path, 1, 7), "The Heron"))
        self.assertEqual(load(self.path, 2)["notes"][0]["body"], "Remember the satchel.")

    def test_upgrade_makes_a_backup_first(self):
        before = contents(self.path)
        migrate(self.path)
        copies = list(backup.folder(self.path).iterdir())
        self.assertEqual(len(copies), 1)
        self.assertEqual((backup.inspect(copies[0]), contents(copies[0])), (1, before))
        migrate(self.path)  # Already current: no second backup.
        self.assertEqual(len(list(backup.folder(self.path).iterdir())), 1)

    def test_failed_upgrade_changes_nothing(self):
        before = contents(self.path)
        bad = self.path.with_name("bad.sql")
        bad.write_text("CREATE TABLE half (x); INSERT INTO nowhere VALUES (1);", encoding="utf-8")
        with mock.patch.object(db, "MIGRATIONS", [db.MIGRATIONS[0], bad]):
            with self.assertRaises(sqlite3.Error):
                migrate(self.path)
        self.assertEqual((backup.inspect(self.path), contents(self.path)), (1, before))
        with closing(sqlite3.connect(self.path)) as conn:
            self.assertIsNone(conn.execute("SELECT 1 FROM sqlite_master WHERE name = 'half'").fetchone())


class MigrationFromV2(unittest.TestCase):
    """The previous release also stored extraction batches."""

    def test_upgrade_keeps_worlds_and_proposals(self):
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / "old.db"
            with closing(sqlite3.connect(path)) as conn:
                conn.executescript(V1.with_name("v2.sql").read_text(encoding="utf-8"))
            tables = ("fictions", "chapters", "entities", "assertions", "batches", "proposals", "proposal_results")

            def rows(columns=None):
                with closing(sqlite3.connect(path)) as conn:
                    columns = columns or {t: [r[1] for r in conn.execute(f"PRAGMA table_info({t})")] for t in tables}
                    return columns, {t: conn.execute(f"SELECT {', '.join(columns[t])} FROM {t} ORDER BY 1, 2")
                                     .fetchall() for t in tables}

            columns, before = rows()
            self.assertTrue(all(before.values()))
            migrate(path)
            self.assertEqual(rows(columns)[1], before)
            self.assertEqual(backup.inspect(path), len(db.MIGRATIONS))
            self.assertEqual(find(load(path, 1, 12), "Corin Halloran")["aliases"], ["Corin Vale", "The Heron"])
            batch = proposals.load_queue(path, 2)["batch"]
            self.assertEqual((batch["chapter"], sorted(batch["counts"])), (5, ["pending", "rejected"]))
            self.assertEqual(proposals.processing(path, 2)["chapters"][6], "done")


class Backup(WorldCase):
    def test_restore_returns_to_the_backup(self):
        self.entry("Before", 1)
        saved = backup.create(self.path)
        self.entry("After", 1)
        replaced = backup.restore(saved, self.path, len(db.MIGRATIONS))
        self.assertEqual([e["name"] for e in self.at()["entries"]], ["Before"])
        self.assertEqual(len(contents(replaced)["entities"]), 2)

    def test_backup_ignores_an_unfinished_change(self):
        self.conn.execute("INSERT INTO fictions (title) VALUES ('Half done')")
        saved = backup.create(self.path)
        self.conn.rollback()
        self.assertEqual(len(contents(saved)["fictions"]), 1)

    def test_backup_while_writing(self):
        stop = threading.Event()

        def write():
            with closing(connect(self.path)) as conn:
                n = 0
                while not stop.is_set():
                    n += 1
                    with conn:
                        library.set_progress(conn, self.fiction, n)

        writer = threading.Thread(target=write)
        writer.start()
        try:
            for copy in [backup.create(self.path) for _ in range(5)]:
                rows = contents(copy)
                # Progress and its session are written together, so they must agree.
                self.assertEqual(rows["fictions"][0][6], rows["reading_sessions"][-1][3])
        finally:
            stop.set()
            writer.join()

    def test_refuses_unusable_files(self):
        text = self.path.with_name("notes.txt")
        text.write_text("not a database " * 100)
        empty = self.path.with_name("empty.db")
        sqlite3.connect(empty).close()
        newer = backup.create(self.path)
        with closing(sqlite3.connect(newer)) as conn:
            conn.execute("PRAGMA user_version = 99")
        for bad in (text, empty, newer, self.path, self.path.with_name("missing.db")):
            with self.subTest(bad.name), self.assertRaises(backup.BackupError):
                backup.restore(bad, self.path, len(db.MIGRATIONS))
        self.assertEqual(library.get_fiction(self.conn, self.fiction)["title"], "Test")
        with self.assertRaises(backup.BackupError):
            backup.create(self.path, newer)
