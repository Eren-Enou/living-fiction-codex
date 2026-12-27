"""The proposal format, extraction requests, and importing."""

import json
from pathlib import Path
from unittest import mock

from codex import authoring, library, proposals
from codex.db import Invalid
from codex.extraction import build_context, build_request
from codex.extraction import format as fmt
from codex.extraction.assistant import write_prompt
from codex.extraction.fixture import load_story
from codex.sources.salvage import load_salvage
from codex.jsontext import MAX_DEPTH
from tests.support import WorldCase, full_batches


def document(chapter, fiction="Test", **sections):
    return {"format": "codex-proposals", "version": 1, "fiction": fiction, "chapter": chapter, **sections}


class Format(WorldCase):
    def errors(self, response, chapter=5):
        with self.assertRaises(Invalid) as caught:
            fmt.parse(response, "Test", chapter)
        return " ".join([str(caught.exception), *caught.exception.details])

    def test_nesting_limit_does_not_depend_on_python(self):
        """Interpreters disagree on when nesting fails, and on the exception. The limit is ours."""
        def nested(levels):
            return '{"a": ' * levels + "1" + "}" * levels

        self.assertIn("nested too deeply", self.errors(nested(MAX_DEPTH + 1)))
        self.assertIn("nested too deeply", self.errors('{"a": ' + "[" * 100_000))
        self.assertIn("not a Codex extraction response", self.errors(nested(MAX_DEPTH)))
        brackets = json.dumps({"format": 'x\\"' + "[{" * 100})  # Inside text they are not nesting.
        self.assertIn("not a Codex extraction response", self.errors(brackets + "[" * 100))
        with mock.patch("json.JSONDecoder.raw_decode", side_effect=AssertionError("must not be reached")):
            self.assertIn("nested too deeply", self.errors('{"a": ' * 5000))
        self.assertIn("cannot be read", self.errors('{"a": ' + "9" * 5000 + "}"))

    def test_documented_example_is_valid(self):
        text = (Path(__file__).parents[1] / "docs" / "EXTRACTION.md").read_text(encoding="utf-8")
        records, ignored = fmt.parse(text.split("```json")[1], "Glass Orchard", 2)
        self.assertEqual((len(records), ignored), (4, []))

    def test_schema_and_parser_agree(self):
        """Every demo response, and a maximal one, satisfies the published schema's own rules."""
        published = fmt.schema()["properties"]
        for story in load_story()["chapters"]:
            for section, rows in story["response"].items():
                item = published[section]["items"]
                for row in rows:
                    self.assertLessEqual(set(item["required"]), set(row))
                    self.assertLessEqual(set(row), set(item["properties"]))
        for section, (kind, fields) in fmt.FIELDS.items():
            row = {"text": "x", "key": "k", "flag": True, "kind": "item", "basis": "theory", "ref": 1,
                   "replaces": [{"record": 1, "how": "conflicts"}]}
            full = {f: row[t] for f, (t, _, _) in fields.items()}
            records, ignored = fmt.parse(document(5, **{section: [full]}), "Test", 5)
            self.assertEqual((records[0]["kind"], ignored), (kind, []))
            # What the parser produces is what the editor accepts.
            data = records[0]["data"]
            self.assertEqual(fmt.clean(kind, data, 5), data)
            for field in fmt.schema()["properties"][section]["items"]["required"]:
                self.assertIn(field, self.errors(document(5, **{section: [{**full, field: None}]})))

    def test_accepts_json_wrapped_by_an_assistant(self):
        body = json.dumps(document(5, entities=[{"key": "a", "kind": "item", "name": "Cup"}]), indent=1)
        for raw in (body, f"```json\n{body}\n```", f"Here you go:\n\n{body}\n\nAnything else?"):
            self.assertEqual(fmt.parse(raw, "Test", 5)[0][0]["data"]["name"], "Cup")

    def test_explains_what_is_wrong(self):
        fact = {"entry": "A", "label": "x", "text": "y", "basis": "narrative"}
        for response, expected in (
                ("no json here", "No JSON"), ('{"format": "codex-proposals", ', "broken near line 1"),
                ("[1]", "No JSON"), ('{"a": ' * 5000, "nested too deeply"),
                ({"format": "other"}, "not a Codex extraction response"),
                ({**document(5), "version": 2}, "reads version 1"),
                (document(4, facts=[fact]), "different chapter"),
                (document(5, "Other", facts=[fact]), "different fiction"),
                (document(5), "no proposals"), (document(5, facts="x"), "facts must be a list"),
                (document(5, facts=[7]), "facts[0] must be an object"),
                (document(5, facts=[{**fact, "basis": "fact"}]), "facts[0].basis must be one of"),
                (document(5, facts=[{**fact, "entry": True}]), "must be an entry id"),
                (document(5, facts=[{**fact, "text": "y" * 5000}]), "longer than 4000"),
                (document(5, facts=[{**fact, "replaces": [{"record": 1, "how": "gone"}]}]), "how"),
                (document(5, facts=[{**fact, "key": "k"}, {**fact, "key": "k"}]), "more than once"),
                (document(5, facts=[fact] * 501), "most accepted at once")):
            with self.subTest(expected):
                self.assertIn(expected, self.errors(response))

    def test_reports_every_error_and_ignored_field(self):
        text = self.errors(document(5, facts=[{"entry": 1}], names=[{"name": "x"}]))
        for field in ("facts[0].label", "facts[0].text", "facts[0].basis", "names[0].entry"):
            self.assertIn(field, text)
        _, ignored = fmt.parse(document(5, summary="s", entities=[
            {"key": "a", "kind": "item", "name": "Cup", "colour": "red"}]), "Test", 5)
        self.assertEqual(ignored, ["summary", "entities[0].colour"])


class Request(WorldCase):
    def setUp(self):
        super().setUp()
        self.corin = self.entry("Corin", 5)
        self.fact(self.corin, "occupation", "Merchant", 5)
        self.fact(self.corin, "station", "FUTURE prince", 80)
        self.add("name", self.corin, 80, predicate="alias", value="FUTURE alias")
        self.entry("FUTURE queen", 90)
        self.fact(self.corin, "theory", "PRIVATE guess", 6, basis="theory")
        with self.conn:
            authoring.set_chapter(self.conn, self.fiction, 10, {"title": "Ten", "body": "Corin sells salt."})
            authoring.set_chapter(self.conn, self.fiction, 80, {"title": "FUTURE title", "body": "FUTURE"})
            authoring.add_note(self.conn, self.fiction, {"chapter": 10, "body": "PRIVATE note"})
            authoring.add_note(self.conn, self.fiction, {"chapter": 9, "body": "PRIVATE older note"})
            authoring.add_note(self.conn, self.fiction, {"chapter": 80, "body": "FUTURE note"})

    def prompt(self, chapter=10, notes=False):
        return write_prompt(build_request(self.path, {"id": self.fiction, "title": "Test"}, chapter, notes))

    def test_contains_the_past_and_not_the_future(self):
        prompt = self.prompt()
        for expected in ("Corin sells salt.", "Merchant", f'"id":{self.corin}', "Ten"):
            self.assertIn(expected, prompt)
        self.assertNotIn("FUTURE", self.prompt(notes=True))

    def test_private_thoughts_are_left_out_unless_chosen(self):
        self.assertNotIn("PRIVATE", self.prompt())
        chosen = self.prompt(notes=True)
        self.assertIn("PRIVATE note", chosen)
        self.assertNotIn("PRIVATE older note", chosen)
        self.assertNotIn("PRIVATE guess", chosen)

    def test_needs_material_and_a_chapter_already_read(self):
        with self.assertRaises(Invalid):
            self.prompt(11)
        with self.conn:
            library.set_progress(self.conn, self.fiction, 20)
        with self.assertRaises(Invalid) as caught:
            self.prompt(80)
        self.assertNotIn("FUTURE", str(caught.exception))


class Context(WorldCase):
    """Requests stay small in long stories, without losing what is needed to settle references."""

    def context(self, source, chapter=None):
        return build_context(self.at(chapter), source)

    def test_every_entry_is_there_by_id(self):
        corin, wren = self.entry("Corin Vale", 1), self.entry("Wren", 2)
        self.add("name", wren, 3, predicate="alias", value="The Deserter")
        context = self.context("Vale's horse was gone.")
        self.assertEqual([e["id"] for e in context["entries"]], [corin])
        self.assertEqual(context["other_entries"], {"character": [[wren, "Wren", "The Deserter"]]})
        self.assertEqual([e["id"] for e in self.context("the deserter returns")["entries"]], [wren])
        self.assertEqual(self.context("a prevailing wind")["entries"], [])  # Not "Vale" inside a word.

    def test_shared_words_do_not_pull_everyone_in(self):
        for name in ("Captain Ash", "Captain Birch", "Captain Cole", "Captain Dunn"):
            self.entry(name, 1)
        self.assertEqual([e["name"] for e in self.context("Captain Birch spoke to the captain.")["entries"]], ["Captain Birch"])

    def test_open_mysteries_stay_until_solved(self):
        who = self.entry("Who rang the bell?", 1, "mystery")
        self.fact(who, "clue", "A left glove", 4)
        self.fact(who, "resolution", "Nobody did", 50)
        self.assertIn("A left glove", json.dumps(self.context("Rain.", 49)))
        self.assertNotIn("entries", {k: v for k, v in self.context("Rain.", 50).items() if v and k == "entries"})

    def test_long_histories_keep_the_latest_state_and_say_what_is_missing(self):
        corin = self.entry("Corin", 1)
        self.fact(corin, "occupation", "Merchant", 2)
        for n in range(3, 60):
            self.fact(corin, "sighting", f"Seen {n}", n)
        context = self.context("Corin again.")
        text = json.dumps(context)
        self.assertIn("Merchant", text)
        self.assertIn("Seen 59", text)
        self.assertEqual(len(context["records"]) + context["left_out"][0]["older_records"], 58)
        self.assertLessEqual(len(context["records"]), 12)

    def test_nothing_later_changes_the_choice(self):
        corin = self.entry("Corin", 1)
        self.fact(corin, "occupation", "Merchant", 2)
        before = self.context("Corin", 10)
        self.fact(corin, "occupation", "Prince", 80)
        self.add("name", self.entry("Vell", 90), 90, predicate="alias", value="Corin")
        self.assertEqual(self.context("Corin", 10), before)


class Import(WorldCase):
    def bring(self, chapter, fiction=None, title="Test", **sections):
        with self.conn:
            return proposals.import_response(self.conn, self.path, fiction or self.fiction, chapter,
                                             document(chapter, title, **sections), "test", "ai")

    def queue(self, chapter=None):
        return full_batches(self.path, self.fiction, chapter)

    def test_repeated_import_is_recognised(self):
        rows = {"entities": [{"key": "a", "kind": "item", "name": "Cup"}],
                "facts": [{"entry": "Cup", "label": "x", "text": "y", "basis": "narrative"}]}
        first, new = self.bring(5, **rows)
        self.assertTrue(new)
        self.assertEqual(self.bring(5, **rows), (first, False))
        with self.conn:
            proposals.accept(self.conn, self.path, self.fiction, [p["id"] for p in self.queue()[0]["proposals"]])
        self.assertEqual(self.bring(5, **rows), (first, False))  # Even now that "Cup" is an entry.
        self.assertEqual(len(self.queue()), 1)
        self.assertTrue(self.bring(6, **rows)[1])  # The same words in another chapter are another batch.

    def test_unknown_future_and_foreign_references_look_the_same(self):
        with self.conn:
            other = library.create_fiction(self.conn, {"title": "Other", "current_chapter": 100})
        near = self.entry("Near", 1)
        ids = {"future": self.entry("Future", 50), "foreign": self.entry("Foreign", 1, fiction=other),
               "missing": 9999}
        record = {"future": self.fact(near, "x", "y", 60), "missing": 9999}
        fact = {"entry": near, "label": "x", "text": "y", "basis": "narrative"}
        messages = set()
        for i in ids.values():
            with self.assertRaises(Invalid) as caught:
                self.bring(5, facts=[{**fact, "entry": i}])
            messages.add(caught.exception.details[0].replace(str(i), "#"))
        self.assertEqual(len(messages), 1)
        messages = set()
        for i in record.values():
            with self.assertRaises(Invalid) as caught:
                self.bring(5, facts=[{**fact, "replaces": [{"record": i, "how": "changed"}]}])
            messages.add(caught.exception.details[0].replace(str(i), "#"))
        self.assertEqual(len(messages), 1)
        self.assertEqual(self.queue(), [])

    def test_future_name_is_only_an_unknown_name(self):
        self.entry("Future", 50)
        self.bring(5, facts=[{"entry": "Future", "label": "x", "text": "y", "basis": "narrative"}])
        p = self.queue(5)[0]["proposals"][0]
        self.assertEqual(p["data"]["subject"], {"name": "Future"})
        self.assertEqual(p["problems"], ["Choose which entry “Future” means."])

    def test_ambiguous_name_waits_for_the_reader(self):
        one, two = self.entry("Guard", 1), self.entry("Guard", 2)
        self.bring(5, facts=[{"entry": "guard", "label": "x", "text": "y", "basis": "narrative"}])
        p = self.queue()[0]["proposals"][0]
        self.assertFalse(p["ready"])
        with self.assertRaises(Invalid), self.conn:
            proposals.accept(self.conn, self.path, self.fiction, [p["id"]])
        with self.conn:
            proposals.edit(self.conn, self.path, self.fiction, p["id"], {"subject": {"id": two}})
        self.assertTrue(self.queue()[0]["proposals"][0]["ready"])
        self.assertNotEqual(one, two)

    def test_preview_saves_nothing(self):
        fiction = library.get_fiction(self.conn, self.fiction)
        response = document(5, entities=[{"key": "a", "kind": "item", "name": "Cup"}], extra=1)
        seen = proposals.preview(self.path, fiction, 5, response)
        self.assertEqual((seen["proposals"][0]["ready"], seen["ignored"], seen["already_imported"]),
                         (True, ["extra"], False))
        self.assertEqual(self.queue(), [])

    def test_cannot_import_past_progress(self):
        with self.assertRaises(Invalid):
            self.bring(101, entities=[{"key": "a", "kind": "item", "name": "Cup"}])

    def test_worlds_are_processed_independently(self):
        first, second = load_salvage(self.path, 2, 3), load_salvage(self.path, 5, 6)
        state = lambda f: proposals.processing(self.path, f)["chapters"]
        self.assertEqual(state(first), {1: "done", 2: "done", 3: "review", 4: "waiting", 5: "waiting", 6: "waiting"})
        self.assertEqual(state(second), {**{n: "done" for n in range(1, 6)}, 6: "review"})
        self.assertEqual(self.queue(), [])
