"""Future knowledge must never reach an earlier chapter's view."""

import json
import sqlite3

from codex import authoring, library, proposals
from codex.db import Invalid, NotFound
from codex.extraction import build_request
from codex.extraction.assistant import write_prompt
from codex.gate import open_gate
from codex.refresher import refresher
from codex.search import search
from codex.sources.demo import load_demo
from codex.sources.salvage import load_salvage
from codex.knowledge import chapter_texts, load
from codex.views import entry, overview, timeline
from tests.support import WorldCase, find, full_batches


class Reveal(WorldCase):
    """The example from the brief: a merchant at chapter 5, royalty at chapter 80."""

    def setUp(self):
        super().setUp()
        self.corin = self.entry("Corin", 5)
        self.merchant = self.fact(self.corin, "occupation", "Merchant", 5)
        self.crown = self.entry("House Halloran", 70, "faction")
        self.fact(self.corin, "station", "Royal prince", 80,
                  links=[{"target_id": self.merchant, "mode": "corrected"}])
        self.add("name", self.corin, 80, predicate="alias", value="Prince Corin")
        self.add("relationship", self.corin, 80, predicate="heir of", object_id=self.crown)

    def test_before_the_reveal(self):
        world = self.at(40)
        corin = find(world, "Corin")
        self.assertEqual([f["value"] for f in corin["facts"]], ["Merchant"])
        self.assertEqual(corin["aliases"], [])
        self.assertEqual(world["relationships"], [])
        # Not even a hint that the merchant fact will be replaced.
        merchant = corin["facts"][0]
        self.assertEqual((merchant["state"], merchant["superseded_by"]), ("current", []))
        for output in (world, refresher(world), search(world, "corin")):
            blob = json.dumps(output).casefold()
            for secret in ("prince", "royal", "halloran", "heir"):
                self.assertNotIn(secret, blob)
        for secret in ("prince", "royal", "halloran", "heir"):
            self.assertEqual(search(world, secret), [])

    def test_boundary_is_the_chapter_itself(self):
        self.assertEqual(search(self.at(79), "prince"), [])
        self.assertEqual(search(self.at(80), "prince")[0]["name"], "Corin")

    def test_after_the_reveal(self):
        world = self.at(80)
        corin = find(world, "Corin")
        self.assertEqual([f["value"] for f in corin["facts"]], ["Royal prince"])
        self.assertEqual(corin["aliases"], ["Prince Corin"])
        self.assertEqual(world["relationships"][0]["predicate"], "heir of")
        old = next(a for a in corin["history"] if a["id"] == self.merchant)
        self.assertEqual(old["state"], "corrected")

    def test_unmet_entries_do_not_exist(self):
        self.assertIsNone(find(self.at(69), "House Halloran"))
        self.assertIsNotNone(find(self.at(70), "House Halloran"))


class HiddenIdentity(WorldCase):
    def setUp(self):
        super().setUp()
        self.tobin = self.entry("Tobin", 1)
        self.mask = self.entry("The Mask", 3)
        self.guard = self.entry("Guard", 2)
        self.add("relationship", self.guard, 4, predicate="hunts", object_id=self.mask)
        self.identity = self.add("identity", self.mask, 50, object_id=self.tobin)

    def test_two_people_until_revealed(self):
        world = self.at(49)
        self.assertEqual(len(world["entries"]), 3)
        self.assertEqual(find(world, "Tobin")["aliases"], [])
        self.assertEqual(world["relationships"][0]["object"], self.mask)
        self.assertEqual([r["name"] for r in search(world, "mask")], ["The Mask", "Guard"])

    def test_one_person_afterwards(self):
        world = self.at(50)
        self.assertEqual(len(world["entries"]), 2)
        tobin = find(world, "Tobin")
        self.assertEqual((tobin["aliases"], tobin["merged_ids"]), (["The Mask"], [self.mask]))
        self.assertEqual(world["relationships"][0]["object"], self.tobin)
        self.assertIn("The Mask is really Tobin", [m["text"] for m in search(world, "mask")[0]["matches"]])

    def test_false_reveal_separates_again(self):
        self.fact(self.mask, "truth", "Someone else entirely", 60,
                  links=[{"target_id": self.identity, "mode": "corrected"}])
        self.assertEqual(len(self.at(59)["entries"]), 2)
        self.assertEqual(len(self.at(60)["entries"]), 3)

    def test_identity_theory_merges_nothing(self):
        self.add("identity", self.guard, 10, object_id=self.tobin, basis="theory")
        self.assertEqual(len(self.at(49)["entries"]), 3)


class Gate(WorldCase):
    """Unsafe queries are refused by SQLite, so a careless query cannot leak."""

    def setUp(self):
        super().setUp()
        self.entry("Secret", 90)
        self.entry("Known", 1)

    def test_base_tables_are_unreadable(self):
        with open_gate(self.path, self.fiction, 10) as (conn, _):
            for sql in ("SELECT * FROM entities", "SELECT value FROM main.assertions",
                        "SELECT count(*) FROM assertions", "SELECT body FROM notes",
                        "SELECT * FROM chapters", "SELECT * FROM assertion_links",
                        "SELECT * FROM batches", "SELECT * FROM checkpoints", "SELECT * FROM imports",
                        "SELECT * FROM import_items", "SELECT count(*) FROM proposals",
                        "SELECT snapshot FROM proposal_results",
                        "SELECT current_chapter FROM fictions", "SELECT * FROM sqlite_master",
                        "SELECT v.id FROM visible_entities v JOIN assertions a ON a.subject_id = v.id",
                        "SELECT id FROM visible_entities UNION SELECT id FROM entities"):
                with self.subTest(sql), self.assertRaises(sqlite3.DatabaseError):
                    conn.execute(sql).fetchall()
            self.assertEqual(conn.execute("SELECT count(*) FROM visible_entities").fetchone()[0], 1)

    def test_scope_cannot_be_widened(self):
        with open_gate(self.path, self.fiction, 10) as (conn, _):
            for sql in ("UPDATE temp.scope SET chapter = 99", "DROP VIEW visible_entities",
                        "CREATE TEMP VIEW x AS SELECT * FROM entities", "DELETE FROM main.entities",
                        "ATTACH ':memory:' AS other"):
                with self.subTest(sql), self.assertRaises(sqlite3.DatabaseError):
                    conn.execute(sql)

    def test_cannot_look_past_progress(self):
        with self.conn:
            library.set_progress(self.conn, self.fiction, 20)
        with self.assertRaises(Invalid):
            self.at(21)
        self.assertEqual([e["name"] for e in self.at()["entries"]], ["Known"])


class Isolation(WorldCase):
    def setUp(self):
        super().setUp()
        with self.conn:
            self.other = library.create_fiction(self.conn, {"title": "Other", "current_chapter": 100})
        self.here = self.entry("Here", 1)
        self.there = self.entry("There", 1, fiction=self.other)

    def test_views_and_search_stay_in_one_world(self):
        self.assertEqual([e["name"] for e in self.at()["entries"]], ["Here"])
        self.assertEqual(search(self.at(), "there"), [])

    def test_services_reject_foreign_records(self):
        with self.assertRaises(NotFound):
            self.add("relationship", self.here, 5, predicate="knows", object_id=self.there)
        with self.assertRaises(NotFound):
            authoring.update_entry(self.conn, self.fiction, self.there, {"kind": "item"})
        with self.assertRaises(NotFound):
            authoring.add_note(self.conn, self.fiction, {"entity_id": self.there, "body": "x"})

    def test_database_rejects_foreign_records(self):
        with self.assertRaises(sqlite3.IntegrityError), self.conn:
            self.conn.execute(
                """INSERT INTO assertions (fiction_id, kind, subject_id, predicate, object_id, known_from)
                   VALUES (?, 'relationship', ?, 'knows', ?, 1)""", (self.fiction, self.here, self.there))


class EveryChapterOfTheDemos(WorldCase):
    """Compare each gated view with a world in which later chapters were never recorded."""

    LATER = (("proposal_results", "proposal_id IN (SELECT p.id FROM proposals p JOIN batches b"
              " ON b.id = p.batch_id WHERE b.chapter > :n)"),
             ("proposals", "batch_id IN (SELECT id FROM batches WHERE chapter > :n)"),
             ("batches", "chapter > :n"), ("notes", "chapter > :n"), ("assertions", "known_from > :n"),
             ("entities", "introduced_in > :n"), ("checkpoints", "chapter > :n"), ("chapters", "number > :n"))

    def outputs(self, fiction, chapter, words):
        world = load(self.path, fiction, chapter)
        for note in world["notes"]:
            note.pop("created_at")
        texts = chapter_texts(self.path, fiction, chapter)
        title = library.get_fiction(self.conn, fiction)["title"]
        try:
            prompt = write_prompt(build_request(self.path, {"id": fiction, "title": title}, chapter, True))
        except Invalid as problem:
            prompt = str(problem)
        return json.dumps([world, refresher(world), [search(world, w, texts) for w in words],
                           full_batches(self.path, fiction, chapter), overview(world),
                           chapter_texts(self.path, fiction, chapter),
                           [entry(world, e["id"]) for e in world["entries"]], timeline(world, True),
                           proposals.processing(self.path, fiction, chapter), prompt], sort_keys=True)

    def check(self, fiction, chapters, words):
        with_future = {n: self.outputs(fiction, n, words) for n in range(chapters + 1)}
        self.assertEqual(len(set(with_future.values())), chapters + 1)
        for n in range(chapters, -1, -1):
            with self.conn:
                for table, later in self.LATER:
                    self.conn.execute(f"DELETE FROM {table} WHERE fiction_id = :f AND {later}",
                                      {"f": fiction, "n": n})
            with self.subTest(chapter=n):
                self.assertEqual(self.outputs(fiction, n, words), with_future[n])

    def test_lantern_road(self):
        with self.conn:
            demo = load_demo(self.conn)
        self.check(demo, 12, ("corin", "prince", "heron", "wren", "ilse", "fire", "halloran", "page", "a"))

    def test_salvage_rights_fully_reviewed(self):
        self.check(load_salvage(self.path, 6, 6), 6, ("sparrow", "ines", "latch", "marsh", "combine", "a"))

    def test_salvage_rights_with_proposals_waiting(self):
        self.check(load_salvage(self.path, 2, 3), 6, ("sparrow", "load", "marsh", "a"))
