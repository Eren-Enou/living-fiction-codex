"""Starting to use the app part-way through a story."""

import json

from codex import authoring, library, proposals
from codex.db import Invalid, NotFound
from codex.extraction import build_request
from codex.extraction.assistant import write_prompt
from codex.knowledge import load
from tests.support import WorldCase, find, full_batches
from tests.test_extraction import document


class Checkpoint(WorldCase):
    def setUp(self):
        super().setUp()
        with self.conn:
            authoring.set_checkpoint(self.conn, self.fiction, {
                "recap": "Mara stole the cup and hides in Vell.",
                "developments": [
                    {"kind": "entry", "about": {"name": "Mara", "entry_kind": "character", "summary": "A thief"}},
                    {"kind": "relationship", "about": {"name": "Mara"}, "label": "hides in",
                     "other": {"name": "Vell", "entry_kind": "location"}},
                    {"kind": "entry", "about": {"name": "Who sent her?", "entry_kind": "mystery"}}]})

    def test_nothing_is_dated_earlier_than_the_checkpoint(self):
        self.assertEqual(self.at(99)["entries"], [])
        self.assertEqual(self.at(99)["checkpoints"], [])
        world = self.at(100)
        self.assertEqual({e["introduced_in"] for e in world["entries"]}, {100})
        self.assertEqual({a["known_from"] for e in world["entries"] for a in e["history"]}, {100})
        self.assertEqual(world["checkpoints"], [{"chapter": 100, "since": 1, "recap": "Mara stole the cup and hides in Vell."}])

    def test_memory_is_not_verified_against_the_text(self):
        self.assertEqual({a["status"] for e in self.at()["entries"] for a in e["history"]}, {"unverified"})

    def test_incomplete_coverage_is_reported_without_the_recap(self):
        self.assertEqual(library.get_fiction(self.conn, self.fiction)["checkpoints"], [{"since": 1, "chapter": 100}])
        with self.conn:
            library.set_progress(self.conn, self.fiction, 50)
        self.assertEqual(library.get_fiction(self.conn, self.fiction)["checkpoints"], [])
        self.assertNotIn("Mara", json.dumps(self.at(50)))

    def test_history_continues_at_once_and_can_be_made_finer(self):
        with self.conn:
            authoring.record_chapter(self.conn, self.fiction, 101, {"title": "Next", "finished": True, "developments": [
                {"kind": "fact", "about": {"entity_id": find(self.at(), "Mara")["id"]}, "label": "status", "text": "Caught"}]})
        self.assertEqual([f["value"] for f in find(self.at(101), "Mara")["facts"]], ["A thief", "Caught"])
        self.assertEqual([f["value"] for f in find(self.at(100), "Mara")["facts"]], ["A thief"])
        with self.conn:
            authoring.update_entry(self.conn, self.fiction, find(self.at(), "Mara")["id"], {"introduced_in": 12})
        self.assertEqual([e["name"] for e in self.at(12)["entries"]], ["Mara"])
        self.assertEqual(self.at(12)["relationships"], [])

    def test_a_second_checkpoint_covers_only_the_gap(self):
        with self.conn:
            library.set_progress(self.conn, self.fiction, 180)
            authoring.set_checkpoint(self.conn, self.fiction, {"recap": "Later."})
            authoring.set_checkpoint(self.conn, self.fiction, {"chapter": 180, "recap": "Later still."})
        self.assertEqual([(c["since"], c["chapter"], c["recap"][:5]) for c in self.at()["checkpoints"]],
                         [(1, 100, "Mara "), (101, 180, "Later")])

    def test_bad_checkpoints_are_refused(self):
        for data in ({"chapter": 101}, {"chapter": 0}, {"since": 200}, {"recap": 5}, {"developments": [5]}):
            with self.subTest(data), self.assertRaises(Invalid), self.conn:
                authoring.set_checkpoint(self.conn, self.fiction, data)
        with self.assertRaises(NotFound):
            authoring.remove_checkpoint(self.conn, self.fiction, 7)

    def test_recap_can_be_extracted_and_reviewed(self):
        fiction = library.get_fiction(self.conn, self.fiction)
        prompt = write_prompt(build_request(self.path, fiction, 100, checkpoint=True))
        self.assertIn("covers chapters 1 to 100 together", " ".join(prompt.split()))
        self.assertIn("hides in Vell", prompt)
        with self.conn:
            authoring.set_chapter(self.conn, self.fiction, 100, {"body": "The text of one chapter."})
        self.assertNotIn("The text of one chapter", write_prompt(build_request(self.path, fiction, 100, checkpoint=True)))
        self.assertNotIn("hides in Vell.\n", write_prompt(build_request(self.path, fiction, 100)))
        with self.conn:
            proposals.import_response(self.conn, self.path, self.fiction, 100, document(100, facts=[
                {"entry": "Mara", "label": "goal", "text": "Sell the cup", "basis": "narrative"}]), "test", "ai")
        batch = full_batches(self.path, self.fiction)[0]
        with self.conn:
            proposals.accept(self.conn, self.path, self.fiction, [p["id"] for p in batch["proposals"]])
        self.assertIn("Sell the cup", json.dumps(self.at(100)))
        self.assertNotIn("Sell the cup", json.dumps(load(self.path, self.fiction, 99)))
