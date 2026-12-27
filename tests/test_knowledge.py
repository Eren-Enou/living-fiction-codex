"""Versioning, authoring rules, and the refresher."""

import sqlite3

from codex import authoring, library
from codex.db import Invalid, NotFound, connect, migrate
from codex.refresher import refresher
from codex.search import search
from codex.sources.demo import load_demo
from codex.knowledge import load
from tests.support import WorldCase, find


class Versioning(WorldCase):
    def test_changing_relationship(self):
        a, b = self.entry("A", 1), self.entry("B", 1)
        ally = self.add("relationship", a, 5, predicate="ally of", object_id=b)
        self.add("relationship", a, 20, predicate="enemy of", object_id=b,
                 links=[{"target_id": ally, "mode": "changed"}])
        labels = {n: [r["predicate"] for r in self.at(n)["relationships"]] for n in (4, 5, 19, 20)}
        self.assertEqual(labels, {4: [], 5: ["ally of"], 19: ["ally of"], 20: ["enemy of"]})

    def test_renamed_entry_keeps_its_old_name_as_an_alias(self):
        stranger = self.entry("The Stranger", 1)
        self.add("name", stranger, 10, predicate="primary", value="Maren")
        self.assertIsNotNone(find(self.at(9), "The Stranger"))
        self.assertEqual(find(self.at(10), "Maren")["aliases"], ["The Stranger"])

    def test_conflicts_leave_both_standing(self):
        a = self.entry("A", 1)
        first = self.fact(a, "origin", "North", 2)
        second = self.fact(a, "origin", "South", 3, links=[{"target_id": first, "mode": "conflicts"}])
        self.assertEqual(find(self.at(2), "A")["facts"][0]["conflicts_with"], [])
        facts = find(self.at(3), "A")["facts"]
        self.assertEqual([f["conflicts_with"] for f in facts], [[second], [first]])

    def test_guesses_cannot_replace_the_text(self):
        a = self.entry("A", 1)
        fact = self.fact(a, "origin", "North", 2)
        for basis in ("theory", "interpretation"):
            with self.assertRaises(Invalid):
                self.fact(a, "origin", "South", 3, basis=basis,
                          links=[{"target_id": fact, "mode": "changed"}])
        # The failed attempts were rolled back completely.
        self.assertEqual(len(find(self.at(), "A")["facts"]), 1)

    def test_replacement_rules(self):
        a = self.entry("A", 1)
        early, late = self.fact(a, "x", "1", 5), self.fact(a, "x", "2", 5)
        later = self.fact(a, "x", "3", 9)
        link = lambda s, t: authoring.link_assertions(
            self.conn, self.fiction, s, {"target_id": t, "mode": "changed"})
        with self.conn:
            link(late, early)
        for source, target in ((early, late), (early, later), (early, early)):
            with self.assertRaises(Invalid):
                link(source, target)

    def test_moving_a_record_past_its_replacement(self):
        a = self.entry("A", 1)
        old = self.fact(a, "x", "old", 5)
        new = self.fact(a, "x", "new", 9, links=[{"target_id": old, "mode": "changed"}])
        with self.assertRaises(Invalid), self.conn:
            authoring.update_assertion(self.conn, self.fiction, new, {"known_from": 4})
        with self.conn:
            authoring.update_assertion(self.conn, self.fiction, old, {"known_from": 20})
        # Learned at 20, so it is current then, not already out of date.
        self.assertEqual({f["value"] for f in find(self.at(20), "A")["facts"]}, {"new", "old"})

    def test_postponing_an_entry_keeps_its_replacements(self):
        a = self.entry("A", 1, summary="old")
        old = find(self.at(), "A")["facts"][0]["id"]
        self.fact(a, "description", "new", 5, links=[{"target_id": old, "mode": "changed"}])
        with self.conn:
            authoring.update_entry(self.conn, self.fiction, a, {"introduced_in": 20})
        self.assertEqual([f["value"] for f in find(self.at(20), "A")["facts"]], ["new"])

    def test_note_cannot_precede_its_entry(self):
        a = self.entry("A", 10)
        with self.conn:
            note = authoring.add_note(self.conn, self.fiction, {"entity_id": a, "chapter": 12, "body": "n"})
        with self.assertRaises(Invalid), self.conn:
            authoring.update_note(self.conn, self.fiction, note, {"chapter": 3})

    def test_undoing_a_replacement_restores_the_original(self):
        a = self.entry("A", 1)
        old = self.fact(a, "x", "old", 2)
        new = self.fact(a, "x", "new", 3, links=[{"target_id": old, "mode": "corrected"}])
        with self.conn:
            authoring.set_deleted(self.conn, "assertions", self.fiction, new, True)
        self.assertEqual([f["value"] for f in find(self.at(), "A")["facts"]], ["old"])
        with self.conn:
            authoring.set_deleted(self.conn, "assertions", self.fiction, new, False)
        self.assertEqual([f["value"] for f in find(self.at(), "A")["facts"]], ["new"])


class Authoring(WorldCase):
    def test_only_the_text_can_be_verified(self):
        a = self.entry("A", 1)
        with self.assertRaises(Invalid):
            self.fact(a, "x", "y", 2, basis="theory", status="verified")
        with self.assertRaises(sqlite3.IntegrityError), self.conn:
            self.conn.execute("INSERT INTO assertions (fiction_id, kind, subject_id, predicate, value,"
                              " known_from, basis, status) VALUES (?, 'fact', ?, 'x', 'y', 1, 'theory',"
                              " 'verified')", (self.fiction, a))

    def test_nothing_is_known_before_introduction(self):
        a, b = self.entry("A", 1), self.entry("B", 10)
        with self.assertRaises(Invalid):
            self.fact(b, "x", "y", 9)
        with self.assertRaises(Invalid):
            self.add("relationship", a, 9, predicate="knows", object_id=b)

    def test_undated_theory_is_dated_to_progress(self):
        a = self.entry("A", 1)
        with self.conn:
            authoring.add_assertion(self.conn, self.fiction, {
                "kind": "fact", "subject_id": a, "predicate": "theory", "value": "Guess", "basis": "theory"})
        self.assertEqual(self.at(99)["theories"], [])
        self.assertEqual(self.at(100)["theories"][0]["known_from"], 100)
        self.assertEqual(find(self.at(100), "A")["facts"], [])

    def test_editing(self):
        a = self.entry("A", 1)
        fact = self.fact(a, "x", "typo", 5)
        with self.conn:
            authoring.update_assertion(self.conn, self.fiction, fact, {"value": "fixed", "known_from": 8})
        self.assertEqual(find(self.at(7), "A")["facts"], [])
        self.assertEqual(find(self.at(8), "A")["facts"][0]["value"], "fixed")

    def test_moving_an_introduction_moves_its_name(self):
        a = self.entry("A", 5, summary="First seen")
        for chapter in (9, 3):
            with self.conn:
                authoring.update_entry(self.conn, self.fiction, a, {"introduced_in": chapter})
            self.assertEqual(self.at(chapter - 1)["entries"], [])
            self.assertEqual(find(self.at(chapter), "A")["facts"][0]["value"], "First seen")

    def test_entry_always_has_a_name(self):
        a = self.entry("A", 5)
        name = find(self.at(), "A")["history"][0]["id"]
        with self.assertRaises(Invalid), self.conn:
            authoring.set_deleted(self.conn, "assertions", self.fiction, name, True)
        with self.assertRaises(Invalid), self.conn:
            authoring.update_assertion(self.conn, self.fiction, name, {"known_from": 6})
        self.assertIsNotNone(find(self.at(5), "A"))

    def test_deleting_an_entry_is_reversible(self):
        a = self.entry("A", 1)
        self.fact(a, "x", "later", 50)
        for deleted, count in ((True, 0), (False, 1)):
            with self.conn:
                authoring.set_deleted(self.conn, "entities", self.fiction, a, deleted)
            self.assertEqual(len(self.at()["entries"]), count)
        self.assertEqual(find(self.at(), "A")["facts"][0]["value"], "later")


class Library(WorldCase):
    def test_progress_persists_and_records_a_session(self):
        with self.conn:
            library.set_progress(self.conn, self.fiction, 101)
        self.conn.close()
        migrate(self.path)  # A restart runs migrations again; it must change nothing.
        self.conn = connect(self.path)
        fiction = library.get_fiction(self.conn, self.fiction)
        self.assertEqual(fiction["current_chapter"], 101)
        self.assertIsNotNone(fiction["last_read_at"])
        self.conn.close()

    def test_rejects_bad_input(self):
        for bad in ({"title": " "}, {"title": "x", "status": "?"},
                    {"title": "x", "source_url": "javascript:alert(1)"},
                    {"title": "x", "cover_url": "http://[bad"}, {"title": "x", "current_chapter": -1},
                    {"title": "x", "current_chapter": True}):
            with self.subTest(bad), self.assertRaises(Invalid):
                library.create_fiction(self.conn, bad)

    def test_deleted_fiction_is_gone(self):
        with self.conn:
            library.set_fiction_deleted(self.conn, self.fiction, True)
        with self.assertRaises(NotFound):
            self.at()


class Demo(WorldCase):
    def setUp(self):
        super().setUp()
        with self.conn:
            self.demo = load_demo(self.conn)

    def world(self, chapter):
        return load(self.path, self.demo, chapter)

    def test_corin(self):
        before, unmasked, crowned = (self.world(n) for n in (7, 8, 10))
        self.assertEqual(find(before, "Corin Vale")["aliases"], [])
        self.assertEqual(find(unmasked, "Corin Vale")["aliases"], ["The Heron"])
        self.assertEqual(find(crowned, "Corin Halloran")["aliases"], ["Corin Vale", "The Heron"])

    def test_refresher(self):
        def mysteries(chapter):
            world = self.world(chapter)
            names = {e["id"]: e["name"] for e in world["entries"]}
            return {names[i] for i in refresher(world)["mysteries"]}

        self.assertIn("Who burned the ledger?", mysteries(10))
        self.assertNotIn("Who burned the ledger?", mysteries(11))
        summary = refresher(self.world(12))
        self.assertEqual((summary["since"], [d["chapter"] for d in summary["developments"]]), (10, [12, 11, 10]))
        self.assertTrue(summary["characters"] and summary["relationships"] and summary["mechanics"])
        self.assertEqual(refresher(self.world(0))["developments"], [])

    def test_search_ignores_case_and_accents(self):
        world = self.world(12)
        self.assertEqual(search(world, "HÉRON")[0]["name"], "Corin Halloran")
        self.assertEqual(search(world, "  "), [])
