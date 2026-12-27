"""Correcting duplicates and chapter numbers."""

import json

from codex import authoring, intake, library, maintenance, proposals
from codex.db import Invalid, NotFound
from codex.sources.salvage import load_salvage
from codex.views import entry
from tests.support import WorldCase, find, full_batches
from tests.test_extraction import document
from tests.test_intake import chapters


class Duplicates(WorldCase):
    def setUp(self):
        super().setUp()
        self.corin = self.entry("Corin", 10)
        self.copy = self.entry("Corin Vale", 3)
        self.guard = self.entry("Guard", 2)
        self.fact(self.corin, "occupation", "Merchant", 12)
        self.fact(self.copy, "origin", "The coast", 5, status="verified", source_note="ch 5")
        self.add("relationship", self.guard, 6, predicate="watches", object_id=self.copy)
        with self.conn:
            authoring.add_note(self.conn, self.fiction, {"entity_id": self.copy, "chapter": 7, "body": "Hm."})

    def merge(self, kept=None, copy=None):
        with self.conn:
            maintenance.merge(self.conn, self.fiction, kept or self.corin, copy or self.copy)

    def rows(self):
        return [tuple(r) for t in ("assertions", "notes", "assertion_links") for r in self.conn.execute(f"SELECT * FROM {t} ORDER BY 1, 2")]

    def test_everything_is_kept_and_shown_together(self):
        before = self.rows()
        self.merge()
        self.assertEqual(self.rows(), before)  # The records themselves are untouched.
        corin = find(self.at(), "Corin")
        self.assertEqual((corin["id"], corin["introduced_in"], corin["aliases"]), (self.corin, 3, ["Corin Vale"]))
        self.assertEqual([(f["value"], f["known_from"], f["status"], f["source_note"]) for f in corin["facts"]],
                         [("The coast", 5, "verified", "ch 5"), ("Merchant", 12, "unverified", "")])
        self.assertEqual(self.at()["relationships"][0]["object"], self.corin)
        self.assertEqual(entry(self.at(), self.copy)["notes"][0]["body"], "Hm.")

    def test_history_shows_only_what_was_known(self):
        self.merge()
        self.assertEqual([e["name"] for e in self.at(2)["entries"]], ["Guard"])
        early = entry(self.at(5), self.corin)
        self.assertEqual((early["name"], early["aliases"], early["records"]), ("Corin Vale", [], 2))
        self.assertEqual(self.at(5)["own_names"][self.corin], "Corin Vale")

    def test_a_later_duplicate_is_not_announced_and_does_not_rename(self):
        self.merge(self.copy, self.corin)
        self.assertEqual(self.at(9)["duplicates"], [])
        self.assertEqual(find(self.at(), "Corin Vale")["aliases"], ["Corin"])

    def test_separating_restores_everything(self):
        views = [json.dumps(self.at(n)) for n in (2, 5, 12, 100)]
        self.merge()
        with self.conn:
            maintenance.separate(self.conn, self.fiction, self.copy)
        self.assertEqual([json.dumps(self.at(n)) for n in (2, 5, 12, 100)], views)

    def test_records_can_be_added_from_the_first_meeting(self):
        self.merge()
        self.fact(self.corin, "status", "Tired", 4)
        with self.assertRaises(Invalid):
            self.fact(self.corin, "status", "Unborn", 2)
        self.assertEqual([f["value"] for f in find(self.at(4), "Corin Vale")["facts"]], ["Tired"])

    def test_a_reveal_in_the_story_is_not_a_duplicate(self):
        self.add("identity", self.copy, 50, object_id=self.corin)
        with self.assertRaises(Invalid) as caught:
            self.merge()
        self.assertIn("story itself reveals", str(caught.exception))
        self.assertEqual(len(self.at(49)["entries"]), 3)

    def test_a_hidden_reveal_is_neither_mentioned_nor_harmful(self):
        with self.conn:
            library.set_progress(self.conn, self.fiction, 40)
        self.add("identity", self.copy, 50, object_id=self.corin)
        self.merge()  # Refusing would give the reveal away.
        with self.conn:
            library.set_progress(self.conn, self.fiction, 100)
        self.assertEqual([e["name"] for e in self.at()["entries"]], ["Corin", "Guard"])

    def test_impossible_merges_are_refused(self):
        with self.conn:
            other = library.create_fiction(self.conn, {"title": "Other", "current_chapter": 100})
        there = self.entry("Corin", 1, fiction=other)
        for kept, copy, error in ((self.corin, self.corin, Invalid), (self.corin, there, NotFound), (there, self.corin, NotFound), (self.corin, None, NotFound)):
            with self.subTest(copy=copy), self.assertRaises(error):
                maintenance.merge(self.conn, self.fiction, kept, copy)
        self.merge()
        for kept, copy in ((self.guard, self.copy), (self.copy, self.guard), (self.guard, self.corin)):
            with self.subTest(kept=kept, copy=copy), self.assertRaises(Invalid):
                maintenance.merge(self.conn, self.fiction, kept, copy)

    def test_proposals_follow_the_kept_entry(self):
        with self.conn:
            proposals.import_response(self.conn, self.path, self.fiction, 20, document(
                20, facts=[{"entry": self.copy, "label": "mood", "text": "Glad", "basis": "narrative"}]), "test", "ai")
        self.merge()
        p = full_batches(self.path, self.fiction)[0]["proposals"][0]
        self.assertEqual((p["data"]["subject"], p["ready"]), ({"id": self.corin}, True))
        with self.conn:
            proposals.accept(self.conn, self.path, self.fiction, [p["id"]])
        self.assertIn("Glad", [f["value"] for f in find(self.at(), "Corin")["facts"]])

    def test_reversing_a_batch_keeps_an_entry_that_absorbed_another(self):
        with self.conn:
            batch, _ = proposals.import_response(self.conn, self.path, self.fiction, 20, document(
                20, entities=[{"key": "k", "kind": "character", "name": "Kell"}]), "test", "ai")
        with self.conn:
            proposals.accept(self.conn, self.path, self.fiction, [p["id"] for p in proposals.load_queue(self.path, self.fiction)["batch"]["proposals"]])
        kell = find(self.at(), "Kell")["id"]
        self.merge(kell, self.copy)
        with self.conn:
            proposals.reverse(self.conn, self.fiction, batch)
        self.assertEqual(len(find(self.at(), "Kell")["facts"]), 1)

    def test_suspects(self):
        self.entry("The Guard", 4)
        self.entry("Guard", 4, "faction")
        self.entry("Corrin", 8)
        pairs = {frozenset((p["a"], p["b"])) for p in maintenance.suspects(self.at())}
        self.assertIn(frozenset((self.corin, self.copy)), pairs)
        self.assertEqual(len(pairs), 3)
        self.assertEqual(maintenance.suspects(self.at(2)), [])


class Renumbering(WorldCase):
    def setUp(self):
        super().setUp()
        self.salvage = load_salvage(self.path, 4, 5)

    def shape(self, fiction, moved=lambda n: n):
        """Every view of a world, with each chapter number passed through `moved`."""
        progress = library.get_fiction(self.conn, fiction)["current_chapter"]
        out = {}
        for n in range(progress + 1):
            w = self.at(n, fiction)
            out[moved(n)] = json.dumps([[e["name"], [(a["id"], moved(a["known_from"]), a["state"]) for a in e["history"]]] for e in w["entries"]]
                                       + [[moved(c["number"]), c["title"], c["has_text"]] for c in w["chapters"]]
                                       + [[moved(b["chapter"]), b["counts"], [(moved(p["data"]["known_from"]), p["ready"]) for p in b["proposals"]]]
                                          for b in full_batches(self.path, fiction, n)])
        return out

    def test_inserting_moves_everything_dated_later(self):
        expected = self.shape(self.salvage, lambda n: n + 2 if n >= 4 else n)
        other = [json.dumps(self.at(n)) for n in (5, 100)]
        with self.conn:
            maintenance.insert_chapters(self.conn, self.salvage, 4, 2)
            self.conn.execute("DELETE FROM chapters WHERE fiction_id = ? AND number IN (4, 5)", (self.salvage,))
        actual = self.shape(self.salvage)
        self.assertEqual({n: actual[n] for n in expected}, expected)
        self.assertEqual(library.get_fiction(self.conn, self.salvage)["current_chapter"], 8)
        self.assertEqual([json.dumps(self.at(n)) for n in (5, 100)], other)

    def test_removing_an_inserted_chapter_undoes_it(self):
        before = self.shape(self.salvage)
        sessions = [tuple(r) for r in self.conn.execute("SELECT * FROM reading_sessions")]
        with self.conn:
            maintenance.insert_chapters(self.conn, self.salvage, 3)
            maintenance.remove_chapter(self.conn, self.salvage, 3)
        self.assertEqual(self.shape(self.salvage), before)
        self.assertEqual([tuple(r) for r in self.conn.execute("SELECT * FROM reading_sessions")], sessions)

    def test_joined_chapter_moves_into_the_one_before(self):
        with self.conn:
            authoring.add_note(self.conn, self.salvage, {"chapter": 4, "body": "On four"})
            maintenance.remove_chapter(self.conn, self.salvage, 4)
        world = self.at(3, self.salvage)
        self.assertEqual([n["body"] for n in world["notes"]], ["On four"])
        self.assertIn("Sparrow", find(world, "Latch")["aliases"])  # Revealed in what was chapter 4.
        self.assertEqual(library.get_fiction(self.conn, self.salvage)["current_chapter"], 5)

    def test_reversal_still_recognises_untouched_records(self):
        batch = next(b for b in full_batches(self.path, self.salvage) if b["chapter"] == 4)
        with self.conn:
            maintenance.insert_chapters(self.conn, self.salvage, 2)
            proposals.reverse(self.conn, self.salvage, batch["id"])
        after = next(b for b in full_batches(self.path, self.salvage) if b["id"] == batch["id"])
        self.assertEqual((after["chapter"], set(after["counts"])), (5, {"reversed"}))

    def test_checkpoints_and_hidden_imports_move_too(self):
        with self.conn:
            authoring.set_checkpoint(self.conn, self.fiction, {"recap": "R", "since": 40})
            done = intake.run(self.conn, self.fiction, "json", intake.read("json", chapters({"number": 120, "title": "Later"})))
            maintenance.insert_chapters(self.conn, self.fiction, 30)
        self.assertEqual(self.at()["checkpoints"][0], {"chapter": 101, "since": 41, "recap": "R"})
        self.assertEqual(self.conn.execute("SELECT number FROM chapters WHERE title = 'Later'").fetchone()[0], 121)
        with self.conn:
            intake.undo(self.conn, self.fiction, done["import_id"])
        self.assertIsNone(self.conn.execute("SELECT 1 FROM chapters WHERE title = 'Later'").fetchone())

    def test_a_range_starting_at_a_removed_chapter_starts_at_the_next(self):
        with self.conn:
            authoring.set_checkpoint(self.conn, self.fiction, {"recap": "R", "since": 40})
            maintenance.remove_chapter(self.conn, self.fiction, 40)
        self.assertEqual(self.at()["checkpoints"][0], {"chapter": 99, "since": 40, "recap": "R"})

    def test_out_of_range_is_refused(self):
        for action in (lambda: maintenance.insert_chapters(self.conn, self.fiction, 0), lambda: maintenance.insert_chapters(self.conn, self.fiction, 102),
                       lambda: maintenance.insert_chapters(self.conn, self.fiction, 5, 0), lambda: maintenance.remove_chapter(self.conn, self.fiction, 101),
                       lambda: maintenance.remove_chapter(self.conn, self.fiction, 0), lambda: maintenance.insert_chapters(self.conn, self.fiction, "5")):
            with self.assertRaises(Invalid):
                action()
