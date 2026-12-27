"""Moving one world between libraries."""

import copy
import json

from codex import authoring, library, maintenance, portable, proposals
from codex.db import Invalid
from codex.sources.demo import load_demo
from codex.sources.salvage import load_salvage
from tests.support import WorldCase, find, full_batches


class Portable(WorldCase):
    def setUp(self):
        super().setUp()
        # Ids of different kinds of record start far apart, so that no two can be confused below.
        someone = self.entry("Someone", 1)
        with self.conn:
            for table, columns, values in (
                    ("assertions", "kind, subject_id, predicate, value, known_from", ("fact", someone, "x", "y", 1)),
                    ("notes", "chapter, body", (1, "n")), ("batches", "chapter, extractor, origin, format_version, fingerprint", (1, "x", "ai", 1, "f")),
                    ("proposals", "batch_id, key, kind, data", (3 * 10**6, "k", "entity", "{}"))):
                self.conn.execute(f"INSERT INTO {table} (id, fiction_id, {columns}) VALUES (?, ?, {', '.join('?' * len(values))})",
                                  ({"assertions": 1, "notes": 2, "batches": 3, "proposals": 4}[table] * 10**6, self.fiction, *values))
        self.salvage = load_salvage(self.path, 4, 5)
        with self.conn:
            self.lantern = load_demo(self.conn)
            authoring.set_checkpoint(self.conn, self.lantern, {"chapter": 2, "recap": "So far."})
        with self.conn:
            extra = authoring.create_entry(self.conn, self.lantern, {"kind": "character", "name": "Corinn", "introduced_in": 3})
            maintenance.merge(self.conn, self.lantern, find(self.at(12, self.lantern), "Corin Halloran")["id"], extra)

    def shape(self, fiction):
        """Every view with database ids replaced by their order."""
        ids = {}
        def plain(value, key=None):
            if isinstance(value, dict):
                return {str(k): plain(v, k) for k, v in value.items() if k not in ("created_at", "own_names", "fiction_id")}
            if isinstance(value, list):
                return [plain(v, key) for v in value]
            if isinstance(value, int) and not isinstance(value, bool) and key not in (
                    "chapter", "number", "known_from", "introduced_in", "since", "has_text", "pending", "accepted", "from_duplicate"):
                return ids.setdefault(value, len(ids))
            return value
        progress = library.get_fiction(self.conn, fiction)["current_chapter"]
        return [plain([self.at(n, fiction), [{k: v for k, v in b.items() if k != "linked"} for b in full_batches(self.path, fiction, n)]])
                for n in range(progress + 1)]

    def bring(self, document):
        with self.conn:
            return portable.import_world(self.conn, document)

    def test_round_trip_keeps_every_chapter_view(self):
        for fiction in (self.salvage, self.lantern):
            with self.subTest(fiction):
                document = json.loads(json.dumps(portable.export_everything(self.conn, fiction)))
                new = self.bring(document)
                self.assertEqual(self.shape(new), self.shape(fiction))
                self.assertEqual(library.get_fiction(self.conn, new)["title"], library.get_fiction(self.conn, fiction)["title"] + " (imported)")
                self.assertTrue(self.bring(document) > new)

    def test_imported_proposals_still_work(self):
        new = self.bring(portable.export_everything(self.conn, self.salvage))
        batches = full_batches(self.path, new)
        with self.conn:
            proposals.accept(self.conn, self.path, new, [p["id"] for p in batches[0]["proposals"]])
            proposals.reverse(self.conn, new, batches[0]["id"])
            proposals.reverse(self.conn, new, batches[1]["id"])
        self.assertEqual(full_batches(self.path, new)[1]["counts"], {"reversed": len(batches[1]["proposals"])})
        self.assertEqual(full_batches(self.path, self.salvage)[1]["counts"], batches[1]["counts"])

    def test_full_export_is_labelled(self):
        self.assertTrue(portable.export_everything(self.conn, self.salvage)["spoilers"].startswith("SPOILERS"))

    def test_export_as_of_a_chapter_holds_nothing_later(self):
        fiction = library.get_fiction(self.conn, self.lantern)
        document = portable.export_known(self.path, fiction, 5)
        blob = json.dumps(document)
        for secret in ("Halloran", "prince", "Prince"):
            self.assertNotIn(secret, blob)
        self.assertEqual(max(a["known_from"] for a in document["tables"]["assertions"]), 5)
        new = self.bring(document)
        self.assertEqual(library.get_fiction(self.conn, new)["current_chapter"], 5)
        names = lambda f: [(e["name"], len(e["history"])) for e in self.at(5, f)["entries"]]
        self.assertEqual(names(new), names(self.lantern))

    def test_personal_material_can_be_left_out(self):
        with self.conn:
            authoring.add_note(self.conn, self.salvage, {"body": "PRIVATE", "chapter": 2})
            gone = authoring.add_note(self.conn, self.salvage, {"body": "DELETED", "chapter": 2})
            authoring.set_deleted(self.conn, "notes", self.salvage, gone, True)
        full = json.dumps(portable.export_everything(self.conn, self.salvage))
        self.assertIn("PRIVATE", full)
        self.assertNotIn("DELETED", full)
        body = self.conn.execute("SELECT body FROM chapters WHERE fiction_id = ? AND number = 1", (self.salvage,)).fetchone()[0]
        lean = portable.export_everything(self.conn, self.salvage, text=False, notes=False)
        self.assertNotIn("PRIVATE", json.dumps(lean))
        self.assertNotIn(body[:40], json.dumps(lean["tables"]["chapters"]))
        self.bring(lean)

    def test_damaged_files_change_nothing(self):
        good = portable.export_everything(self.conn, self.salvage)
        def broken(change):
            bad = copy.deepcopy(good)
            change(bad)
            return bad
        t = lambda d, name: d["tables"][name]
        cases = [None, [], {}, broken(lambda d: d.update(version=9)), broken(lambda d: d.pop("tables")),
                 broken(lambda d: d["tables"].update(sqlite_master=[])), broken(lambda d: d["fiction"].update(title=5)),
                 broken(lambda d: d["fiction"].update(cover_url="javascript:x")), broken(lambda d: d["fiction"].update(current_chapter=-1)),
                 broken(lambda d: t(d, "assertions")[0].update(value=5)), broken(lambda d: t(d, "assertions")[0].update(subject_id=99999)),
                 broken(lambda d: t(d, "assertions")[0].update({"id) --": 1})), broken(lambda d: t(d, "assertions")[0].update(kind="x")),
                 broken(lambda d: t(d, "entities").append(t(d, "entities")[0])), broken(lambda d: t(d, "chapters")[0].update(source_url="x")),
                 broken(lambda d: t(d, "proposals")[-1].update(data="{")), broken(lambda d: t(d, "proposals")[-1].update(data='{"links": 5}')),
                 broken(lambda d: t(d, "proposals")[-1].update(kind="name", data='{"subject": {"name": "x"}, "predicate": "alias", "value": 5}')),
                 broken(lambda d: t(d, "entities")[0].update(introduced_in=999)),
                 broken(lambda d: [t(d, "entities")[i].update(same_as=t(d, "entities")[1 - i]["id"]) for i in (0, 1)])]
        count = lambda: [self.conn.execute(f"SELECT count(*) FROM {n}").fetchone()[0] for n in ("fictions", *portable.TABLES)]
        before = count()
        for i, bad in enumerate(cases):
            with self.subTest(i):
                with self.assertRaises((Invalid, __import__("sqlite3").IntegrityError)):
                    self.bring(bad)
                self.assertEqual(count(), before)
