"""Accepting, rejecting and reversing proposals."""

import json

from codex import authoring, library, proposals
from codex.db import Invalid, NotFound
from codex.refresher import refresher
from codex.search import search
from tests.support import WorldCase, find
from tests.test_extraction import document

TABLES = ("entities", "assertions", "assertion_links", "proposals", "proposal_results", "batches", "chapters")


class ReviewCase(WorldCase):
    def setUp(self):
        super().setUp()
        self.corin = self.entry("Corin", 5)
        self.merchant = self.fact(self.corin, "occupation", "Merchant", 5, status="verified")

    def bring(self, chapter=10, **sections):
        with self.conn:
            return proposals.import_response(self.conn, self.path, self.fiction, chapter,
                                             document(chapter, **sections), "test", "ai")[0]

    def batch(self, batch_id=None, chapter=None):
        batches = proposals.load_queue(self.path, self.fiction, chapter)["batches"]
        return next(b for b in batches if batch_id in (None, b["id"]))

    def by_key(self, batch_id=None):
        return {p["key"]: p for p in self.batch(batch_id)["proposals"]}

    def decide(self, action, *keys, batch_id=None):
        rows = self.by_key(batch_id)
        ids = [rows[k]["id"] for k in keys or rows]
        with self.conn:
            if action == "accept":
                proposals.accept(self.conn, self.path, self.fiction, ids)
            else:
                getattr(proposals, action)(self.conn, self.fiction, ids)

    def reverse(self, batch_id):
        with self.conn:
            proposals.reverse(self.conn, self.fiction, batch_id)

    def dump(self):
        return {t: [tuple(r) for r in self.conn.execute(f"SELECT * FROM {t} ORDER BY 1, 2")] for t in TABLES}

    def royal(self, chapter=80):
        """A house, a tie to it, and a fact that corrects what the reader verified."""
        return self.bring(chapter, entities=[
            {"key": "house", "kind": "faction", "name": "House Halloran", "description": "The royal house."}],
            relationships=[{"key": "heir", "from": self.corin, "label": "heir of", "to": "house",
                            "basis": "narrative", "quote": "the lost heir"}],
            facts=[{"key": "prince", "entry": "Corin", "label": "station", "text": "Prince",
                    "basis": "narrative", "replaces": [{"record": self.merchant, "how": "corrected"}]}])


class Accepting(ReviewCase):
    def test_accepted_knowledge_appears_at_its_chapter_and_not_before(self):
        before = {n: json.dumps(self.at(n)) for n in (5, 40, 79)}
        self.royal()
        self.decide("accept")
        for n, world in before.items():
            now = self.at(n)
            now["chapters"] = json.loads(world)["chapters"]
            self.assertEqual(json.dumps(now), world)
        world = self.at(80)
        self.assertEqual([f["value"] for f in find(world, "Corin")["facts"]], ["Prince"])
        self.assertEqual(world["relationships"][0]["predicate"], "heir of")
        self.assertIsNotNone(find(world, "House Halloran"))

    def test_nothing_from_an_assistant_is_verified(self):
        self.royal()
        self.decide("accept")
        made = [a for e in self.at()["entries"] for a in e["history"] if a["origin"] == "ai"]
        self.assertEqual({a["status"] for a in made}, {"unverified"})
        self.assertEqual({a["source_note"] for a in made if a["predicate"] == "heir of"}, {"the lost heir"})

    def test_waiting_and_rejected_proposals_change_no_view(self):
        def views():
            world = self.at()
            world["chapters"] = []
            return json.dumps([world, refresher(world), search(world, "halloran"), search(world, "prince")])

        before = views()
        self.royal()
        self.assertEqual(views(), before)
        self.decide("reject")
        self.assertEqual(views(), before)
        with self.assertRaises(Invalid):
            self.decide("accept")

    def test_dependencies_must_be_accepted_together(self):
        self.royal()
        before = self.dump()
        with self.assertRaises(Invalid) as caught:
            self.decide("accept", "heir")
        self.assertIn("depends on House Halloran", caught.exception.details[0])
        self.assertEqual(self.dump(), before)
        self.decide("accept", "house")
        self.decide("accept", "heir")
        self.assertEqual(len(self.at()["relationships"]), 1)

    def test_rejecting_an_entry_blocks_what_depends_on_it(self):
        self.royal()
        self.decide("reject", "house")
        self.assertIn("was not accepted", self.by_key()["heir"]["problems"][0])
        self.decide("reopen", "house")
        self.assertEqual(self.by_key()["heir"]["problems"], [])

    def test_failure_part_way_through_leaves_nothing(self):
        self.royal()
        before = self.dump()
        real, calls = authoring.link_assertions, []

        def fail(*args):
            calls.append(args)
            raise Invalid("Simulated failure after records were created.")

        authoring.link_assertions = fail
        try:
            with self.assertRaises(Invalid):
                self.decide("accept")
        finally:
            authoring.link_assertions = real
        self.assertEqual(len(calls), 1)
        self.assertEqual(self.dump(), before)

    def test_one_bad_proposal_stops_the_whole_batch(self):
        self.bring(entities=[{"key": "a", "kind": "item", "name": "Cup"}],
                   facts=[{"entry": "Nobody", "label": "x", "text": "y", "basis": "narrative"}])
        before = self.dump()
        with self.assertRaises(Invalid):
            self.decide("accept")
        self.assertEqual(self.dump(), before)

    def test_replacing_verified_knowledge_needs_a_decision(self):
        self.royal()
        prince = self.by_key()["prince"]
        self.assertEqual((prince["ready"], prince["warnings"]), (False, ["This replaces a record you verified."]))

    def test_guess_cannot_replace_the_text(self):
        self.bring(facts=[{"key": "g", "entry": self.corin, "label": "station", "text": "Prince", "basis": "theory",
                           "replaces": [{"record": self.merchant, "how": "changed"}]}])
        self.assertIn("cannot replace", self.by_key()["g"]["problems"][0])

    def test_links_between_proposals(self):
        self.bring(facts=[{"key": "a", "entry": self.corin, "label": "home", "text": "North", "basis": "narrative"},
                          {"key": "b", "entry": self.corin, "label": "home", "text": "South", "basis": "narrative",
                           "replaces": [{"record": "a", "how": "conflicts"}]}])
        self.decide("accept")
        facts = {f["value"]: f for f in find(self.at(), "Corin")["facts"]}
        self.assertEqual(facts["North"]["conflicts_with"], [facts["South"]["id"]])

    def test_identity_reveal(self):
        self.bring(20, entities=[{"key": "h", "kind": "character", "name": "The Heron"}])
        self.decide("accept")
        self.bring(30, identities=[{"entry": "The Heron", "is": "Corin", "basis": "narrative"}])
        self.decide("accept")
        self.assertIsNotNone(find(self.at(29), "The Heron"))
        self.assertEqual(find(self.at(30), "Corin")["aliases"], ["The Heron"])

    def test_same_proposal_cannot_be_accepted_twice(self):
        self.royal()
        self.decide("accept")
        with self.assertRaises(Invalid):
            self.decide("accept")


class Duplicates(ReviewCase):
    def test_existing_entry_is_noticed_and_can_be_used(self):
        self.bring(entities=[{"key": "c", "kind": "character", "name": "Captain Corin", "description": "Sails."}],
                   facts=[{"key": "f", "entry": "c", "label": "ship", "text": "The Gull", "basis": "narrative"}])
        rows = self.by_key()
        self.assertEqual([d["id"] for d in rows["c"]["duplicates"]], [self.corin])
        self.assertEqual((rows["c"]["ready"], rows["f"]["ready"]), (False, False))
        with self.conn:
            proposals.edit(self.conn, self.path, self.fiction, rows["c"]["id"], {"existing": self.corin})
        self.assertTrue(all(p["ready"] for p in self.by_key().values()))
        self.decide("accept")
        world = self.at()
        self.assertEqual(len(world["entries"]), 1)
        corin = find(world, "Corin")
        self.assertEqual(corin["aliases"], ["Captain Corin"])
        self.assertEqual({f["value"] for f in corin["facts"]}, {"Merchant", "Sails.", "The Gull"})

    def test_duplicate_met_later_is_only_mentioned_in_a_later_view(self):
        self.entry("Mara", 50)
        self.bring(10, entities=[{"key": "m", "kind": "character", "name": "Mara"}])
        at = lambda n: self.batch(chapter=n)["proposals"][0]
        self.assertEqual((at(49)["duplicates"], at(49)["warnings"]), ([], []))
        self.assertEqual((at(50)["duplicates"][0]["usable"], len(at(50)["warnings"])), (False, 1))

    def test_known_record_is_noticed(self):
        self.bring(facts=[{"entry": self.corin, "label": "Occupation", "text": "merchant", "basis": "narrative"}])
        self.assertEqual(self.batch()["proposals"][0]["warnings"], ["The codex already has this record."])


class Editing(ReviewCase):
    def test_edit_is_validated(self):
        self.royal()
        prince = self.by_key()["prince"]["id"]
        hidden = self.entry("Hidden", 100)
        with self.conn:
            library.set_progress(self.conn, self.fiction, 90)
            other = library.create_fiction(self.conn, {"title": "Other", "current_chapter": 100})
        foreign = self.entry("Foreign", 1, fiction=other)
        messages = set()
        for ref in (hidden, foreign, 9999):
            with self.assertRaises(Invalid) as caught, self.conn:
                proposals.edit(self.conn, self.path, self.fiction, prince, {"subject": {"id": ref}})
            messages.add(str(caught.exception))
        self.assertEqual(len(messages), 1)
        for bad in ({"value": ""}, {"known_from": 81}, {"known_from": -1}, {"basis": "fact"}, {"links": [{}]},
                    {"subject": None}, {"links": "x"}):
            with self.subTest(bad), self.assertRaises(Invalid), self.conn:
                proposals.edit(self.conn, self.path, self.fiction, prince, bad)
        with self.conn:
            proposals.edit(self.conn, self.path, self.fiction, prince, {"value": "Crown prince", "links": []})
        self.assertTrue(self.by_key()["prince"]["ready"])

    def test_later_entry_or_record_cannot_be_used_in_an_earlier_chapter(self):
        later = self.entry("Later", 50)
        record = self.fact(self.corin, "x", "y", 60)
        self.bring(10, facts=[{"key": "f", "entry": self.corin, "label": "a", "text": "b", "basis": "narrative"}])
        fact = self.by_key()["f"]["id"]
        before = self.dump()
        for change in ({"subject": {"id": later}}, {"links": [{"record": record, "mode": "changed"}]}):
            with self.subTest(change):
                with self.conn:
                    proposals.edit(self.conn, self.path, self.fiction, fact, {
                        "subject": {"id": self.corin}, "links": [], **change})
                self.assertTrue(self.by_key()["f"]["problems"])
                with self.assertRaises(Invalid):
                    self.decide("accept")
        self.assertEqual(self.dump()["assertions"], before["assertions"])

    def test_decisions_stay_in_their_world_and_behind_progress(self):
        batch = self.royal(80)
        prince = self.by_key()["prince"]["id"]
        with self.conn:
            other = library.create_fiction(self.conn, {"title": "Other", "current_chapter": 100})
            library.set_progress(self.conn, self.fiction, 40)

        def failure(fiction, proposal, batch_id):
            seen = []
            for action in (lambda: proposals.accept(self.conn, self.path, fiction, [proposal]),
                           lambda: proposals.reject(self.conn, fiction, [proposal]),
                           lambda: proposals.edit(self.conn, self.path, fiction, proposal, {}),
                           lambda: proposals.reverse(self.conn, fiction, batch_id)):
                with self.assertRaises(NotFound) as caught, self.conn:
                    action()
                seen.append(str(caught.exception))
            return seen

        # Another world's, an unread chapter's, and a missing proposal are indistinguishable.
        self.assertEqual(failure(other, prince, batch), failure(other, 9999, 9999))
        self.assertEqual(failure(self.fiction, prince, batch), failure(self.fiction, 9999, 9999))
        self.assertEqual(proposals.processing(self.path, self.fiction)["to_review"], 0)
        self.assertEqual(proposals.load_queue(self.path, self.fiction)["batches"], [])


class Reversing(ReviewCase):
    def test_restores_the_earlier_view(self):
        before = json.dumps(self.at()["entries"])
        batch = self.royal()
        self.decide("accept")
        self.reverse(batch)
        self.assertEqual(json.dumps(self.at()["entries"]), before)
        self.assertEqual({p["state"] for p in self.by_key().values()}, {"reversed"})
        self.decide("reopen")
        self.decide("accept")
        self.assertIsNotNone(find(self.at(), "House Halloran"))
        self.reverse(batch)
        with self.assertRaises(Invalid):
            self.reverse(batch)

    def test_keeps_an_entry_the_reader_built_on(self):
        batch = self.royal()
        self.decide("accept")
        house = find(self.at(), "House Halloran")["id"]
        self.fact(house, "motto", "Mine", 85)
        self.reverse(batch)
        world = self.at()
        self.assertEqual({f["value"] for f in find(world, "House Halloran")["facts"]}, {"The royal house.", "Mine"})
        self.assertEqual(world["relationships"], [])
        self.assertEqual([f["value"] for f in find(world, "Corin")["facts"]], ["Merchant"])
        self.assertEqual({k: p["state"] for k, p in self.by_key().items()},
                         {"house": "accepted", "heir": "reversed", "prince": "reversed"})

    def test_keeps_an_entry_with_a_note(self):
        batch = self.royal()
        self.decide("accept")
        with self.conn:
            authoring.add_note(self.conn, self.fiction, {
                "entity_id": find(self.at(), "House Halloran")["id"], "chapter": 90, "body": "n"})
        self.reverse(batch)
        self.assertIsNotNone(find(self.at(), "House Halloran"))

    def test_keeps_what_the_reader_verified_or_edited(self):
        batch = self.royal()
        self.decide("accept")
        prince = find(self.at(), "Corin")["facts"][0]["id"]
        with self.conn:
            authoring.update_assertion(self.conn, self.fiction, prince, {"status": "verified"})
        self.reverse(batch)
        self.assertEqual([f["value"] for f in find(self.at(), "Corin")["facts"]], ["Prince"])

    def test_keeps_a_record_that_was_later_replaced(self):
        """Otherwise the merchant fact would come back to life beside the newest one."""
        batch = self.royal()
        self.decide("accept")
        prince = find(self.at(), "Corin")["facts"][0]["id"]
        self.fact(self.corin, "station", "King", 95, links=[{"target_id": prince, "mode": "changed"}])
        self.reverse(batch)
        self.assertEqual([f["value"] for f in find(self.at(), "Corin")["facts"]], ["King"])

    def test_two_batches_can_be_reversed_in_order(self):
        before = json.dumps(self.at()["entries"])
        first = self.royal()
        self.decide("accept")
        second = self.bring(90, facts=[{"entry": "House Halloran", "label": "seat", "text": "Empty", "basis": "narrative"}])
        self.decide("accept", batch_id=second)
        self.reverse(second)
        self.reverse(first)
        self.assertEqual(json.dumps(self.at()["entries"]), before)


class Recording(WorldCase):
    def test_a_session_is_saved_together(self):
        with self.conn:
            authoring.record_chapter(self.conn, self.fiction, 101, {
                "title": "T", "source_url": "https://example.com/101", "body": "B", "note": "N", "finished": True,
                "developments": [
                    {"kind": "entry", "about": {"name": "The Fire", "entry_kind": "event", "summary": "It burns."}},
                    {"kind": "fact", "about": {"name": "Mara", "entry_kind": "character"}, "label": "role", "text": "Spy"},
                    {"kind": "relationship", "about": {"name": "mara"}, "label": "started",
                     "other": {"name": "The Fire"}}]})
        self.assertEqual(self.at(100)["entries"], [])
        world = self.at()
        self.assertEqual((world["chapter"], len(world["entries"]), len(world["relationships"])), (101, 2, 1))
        self.assertEqual((world["chapters"][-1]["source_url"], world["notes"][0]["body"]), ("https://example.com/101", "N"))

    def test_a_bad_row_saves_nothing(self):
        for row in ({"kind": "fact", "about": {"name": "New", "entry_kind": "character"}, "label": "", "text": "x"},
                    {"kind": "fact", "about": {"name": "New"}, "label": "a", "text": "x"},
                    {"kind": "?", "about": {"name": "New", "entry_kind": "item"}}, {"kind": "fact"}, 5):
            with self.subTest(row), self.assertRaises(Invalid), self.conn:
                authoring.record_chapter(self.conn, self.fiction, 101, {"note": "N", "finished": True, "developments": [row]})
        self.assertEqual(library.get_fiction(self.conn, self.fiction)["current_chapter"], 100)
        self.assertEqual((self.at()["entries"], self.at()["notes"]), ([], []))

    def test_reading_and_processing_are_separate(self):
        with self.conn:
            authoring.record_chapter(self.conn, self.fiction, 50, {"title": "Old", "finished": True})
            authoring.record_chapter(self.conn, self.fiction, 101, {"title": "Unfinished"})
        self.assertEqual(library.get_fiction(self.conn, self.fiction)["current_chapter"], 100)
        state = lambda: proposals.processing(self.path, self.fiction)["chapters"]
        self.assertEqual(state(), {50: "none"})
        with self.conn:
            authoring.set_chapter(self.conn, self.fiction, 50, {"processed": True})
        self.assertEqual(state(), {50: "done"})
