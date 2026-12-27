"""Importing many chapters at once."""

import base64
import io
import json
import zipfile

from codex import authoring, intake, library, proposals
from codex.db import Invalid, NotFound
from codex.intake.plain import heading
from codex.search import search
from codex.knowledge import chapter_texts
from tests.support import WorldCase

TEXT = "Chapter 9: Salt\nMara sold salt.\n\nChapter 10 was a long way off.\n\n## Chapter 10 - Iron\nIron rang.\n=== Chapter 101 ===\nSECRET\n"


def chapters(*rows):
    return json.dumps({"format": "codex-chapters", "version": 1, "chapters": rows})


def book(pages, extra=()):
    """A minimal EPUB. pages: [(file name, xhtml)]"""
    out = io.BytesIO()
    with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as z:
        z.writestr("META-INF/container.xml", '<container xmlns="urn:oasis:names:tc:opendocument:xmlns:container">'
                   '<rootfiles><rootfile full-path="OEBPS/book.opf"/></rootfiles></container>')
        items = "".join(f'<item id="i{i}" href="{name}" media-type="application/xhtml+xml"/>' for i, (name, _) in enumerate(pages))
        refs = "".join(f'<itemref idref="i{i}"/>' for i in range(len(pages)))
        z.writestr("OEBPS/book.opf", f'<package xmlns="http://www.idpf.org/2007/opf"><manifest>{items}</manifest><spine>{refs}</spine></package>')
        for name, html in pages:
            z.writestr(f"OEBPS/{name}", html)
        for name, data in extra:
            z.writestr(name, data)
    return base64.b64encode(out.getvalue()).decode()


class Intake(WorldCase):
    def run_import(self, content, source="json", numbers=None, **options):
        with self.conn:
            return intake.run(self.conn, self.fiction, source, intake.read(source, content, **options), numbers)

    def table(self):
        return {r["number"]: (r["title"], r["body"], r["source_url"]) for r in self.conn.execute(
            "SELECT * FROM chapters WHERE fiction_id = ?", (self.fiction,))}

    def test_text_with_headings(self):
        drafts = intake.read("text", TEXT)
        self.assertEqual([(d.number, d.title) for d in drafts], [(9, "Salt"), (10, "Iron"), (101, "")])
        self.assertIn("Chapter 10 was a long way off.", drafts[0].body)
        for line, expected in (("CHAPTER 3", (3, "")), ("Chapter 3 – A: B", (3, "A: B")), ("Chapter 3 begins", None),
                               ("In Chapter 3: x", None), ("Chapter 3." + " " * 5000, (3, "")), ("Chapter three", None)):
            with self.subTest(line[:20]):
                self.assertEqual(heading(line.strip()), expected)
        for bad in ("no headings", "Prologue text\nChapter 1\nx", " "):
            with self.subTest(bad), self.assertRaises(Invalid):
                intake.read("text", bad)

    def test_import_keeps_progress_and_hides_what_is_ahead(self):
        result = self.run_import(TEXT, "text")
        self.assertEqual((result["chapters"], result["unread"]), (3, 1))
        self.assertEqual(library.get_fiction(self.conn, self.fiction)["current_chapter"], 100)
        world = self.at()
        self.assertEqual([c["number"] for c in world["chapters"] if c["has_text"]], [9, 10])
        self.assertNotIn("SECRET", json.dumps([world, chapter_texts(self.path, self.fiction)]))
        self.assertEqual(search(world, "secret", chapter_texts(self.path, self.fiction)), [])
        states = proposals.processing(self.path, self.fiction)["chapters"]
        self.assertEqual((states[9], 101 in states), ("waiting", False))

    def test_preview_hides_titles_of_unread_chapters(self):
        drafts = intake.read("json", chapters({"number": 100, "title": "Seen"}, {"number": 101, "title": "SECRET", "text": "a b c"},
                                              {"title": "SECRET too", "text": "x"}))
        seen = intake.preview(self.conn, self.fiction, drafts)
        self.assertNotIn("SECRET", json.dumps(seen))
        self.assertEqual([(i["title"], i["hidden"], i["words"]) for i in seen["items"]], [("Seen", False, 0), (None, True, 3), (None, True, 1)])
        self.assertIn("SECRET", json.dumps(intake.preview(self.conn, self.fiction, drafts, reveal=True)))

    def test_nothing_is_overwritten(self):
        with self.conn:
            authoring.set_chapter(self.conn, self.fiction, 5, {"title": "Mine", "body": "My text", "processed": True})
        result = self.run_import(chapters({"number": 5, "title": "Theirs", "text": "Other", "url": "https://example.com/5"}))
        self.assertEqual((result["chapters"], result["kept"]), (1, 1))
        self.assertEqual(self.table()[5], ("Mine", "My text", "https://example.com/5"))
        self.assertEqual(proposals.processing(self.path, self.fiction)["chapters"][5], "done")

    def test_repeating_an_import_adds_nothing(self):
        content = chapters({"number": 5, "title": "T", "text": "B", "note": "N"})
        self.assertIsNotNone(self.run_import(content)["import_id"])
        before = self.table()
        self.assertIsNone(self.run_import(content)["import_id"])
        self.assertEqual((self.table(), len(self.at()["notes"])), (before, 1))

    def test_one_problem_stops_the_whole_import(self):
        before = self.table()
        for rows in (({"number": 1, "title": "a"}, {"title": "no number"}), ({"number": 1, "title": "a"}, {"number": 1, "title": "b"}),
                     ({"number": 1, "title": "a"}, {"number": 2, "url": "javascript:x"}),
                     ({"number": 1, "title": "a"}, {"number": 2, "text": "x" * 1_000_001})):
            with self.subTest(rows[1].keys()), self.assertRaises(Invalid) as caught:
                self.run_import(chapters(*rows))
            self.assertTrue(caught.exception.details)
            self.assertEqual(self.table(), before)
        for rows in ((5,), ({"number": True},), ({"number": -1},), ({"number": 1, "text": 5},), ({"number": 1, "nmae": "x"},)):
            with self.subTest(rows), self.assertRaises(Invalid):
                self.run_import(chapters(*rows))

    def test_failure_while_saving_rolls_back(self):
        before = self.table()
        self.conn.execute("CREATE TEMP TRIGGER stop BEFORE INSERT ON main.chapters WHEN new.number = 3 BEGIN SELECT RAISE(ABORT, 'x'); END")
        with self.assertRaises(Exception):
            self.run_import(chapters(*({"number": n, "title": "t"} for n in (1, 2, 3))))
        self.assertEqual((self.table(), intake.history(self.conn, self.fiction)), (before, []))

    def test_mapping_and_leaving_out(self):
        content = chapters({"title": "A"}, {"title": "Front matter"}, {"number": 1, "title": "C"})
        self.run_import(content, numbers={"0": 7, "1": None, "2": 8})
        self.assertEqual({n: v[0] for n, v in self.table().items() if v[0]}, {7: "A", 8: "C"})
        for bad in ([1], {"x": 1}, {"0": "7"}, {"0": -1}):
            with self.subTest(bad), self.assertRaises(Invalid):
                self.run_import(content, numbers=bad)

    def test_undo_keeps_later_work(self):
        kept = self.entry("Mara", 6)
        with self.conn:
            authoring.set_chapter(self.conn, self.fiction, 7, {"title": "Mine"})
        before = self.table()
        done = self.run_import(chapters(*({"number": n, "title": f"T{n}", "text": f"B{n}", "note": f"N{n}"} for n in (6, 7, 8, 9))))
        with self.conn:
            authoring.set_chapter(self.conn, self.fiction, 8, {"body": "Edited since"})
            note = next(n for n in self.at()["notes"] if n["chapter"] == 9)
            authoring.update_note(self.conn, self.fiction, note["id"], {"body": "Edited note"})
            intake.undo(self.conn, self.fiction, done["import_id"])
        self.assertEqual(self.table(), {**before, 8: ("", "Edited since", ""), 9: ("", "", "")})
        self.assertEqual([n["body"] for n in self.at()["notes"]], ["Edited note"])
        self.assertEqual(self.at()["entries"][0]["id"], kept)
        with self.assertRaises(NotFound):
            intake.undo(self.conn, self.fiction, done["import_id"])

    def test_worlds_do_not_share_imports(self):
        with self.conn:
            other = library.create_fiction(self.conn, {"title": "Other", "current_chapter": 100})
        done = self.run_import(chapters({"number": 5, "title": "T"}))
        self.assertEqual(intake.history(self.conn, other), [])
        with self.assertRaises(NotFound):
            intake.undo(self.conn, other, done["import_id"])

    def test_notes_only(self):
        self.run_import("Chapter 4: X\nI liked this one.", "text", as_notes=True)
        self.assertEqual(self.table()[4][1], "")
        self.assertEqual(self.at()["notes"][0]["body"], "I liked this one.")


class Epub(WorldCase):
    PAGES = [("cover.xhtml", "<html><body><img src='c.png'/></body></html>"),
             ("one.xhtml", "<html><head><title>x</title><style>p{}</style></head><body><h1>Chapter 1: Salt &amp; Iron</h1>"
                           "<p>Mara <em>sold</em>\n salt.</p><script>bad()</script><p>Then left.<br/>Fast.</p></body></html>"),
             ("two.xhtml", "<html><body><h2>An Interlude</h2><p>Rain.</p></body></html>")]

    def test_reads_in_order(self):
        drafts = intake.read("epub", book(self.PAGES))
        self.assertEqual([(d.number, d.title, d.body) for d in drafts],
                         [(1, "Salt & Iron", "Mara sold salt.\n\nThen left.\n\nFast."), (None, "An Interlude", "Rain.")])

    def test_unusable_files_are_refused(self):
        lock = ("META-INF/encryption.xml", '<encryption><EncryptedData><CipherData><CipherReference URI="OEBPS/one.xhtml"/></CipherData></EncryptedData></encryption>')
        empty = io.BytesIO()
        zipfile.ZipFile(empty, "w").close()
        bomb = '<!DOCTYPE x [<!ENTITY a "aaaa"><!ENTITY b "&a;&a;">]><encryption>&b;</encryption>'
        for name, content, expected in (
                ("text", "hello", "not an EPUB"), ("base64", base64.b64encode(b"hello").decode(), "not an EPUB"),
                ("empty", base64.b64encode(empty.getvalue()).decode(), "damaged"),
                ("cut", base64.b64encode(base64.b64decode(book(self.PAGES))[:300]).decode(), "not an EPUB"),
                ("entities", book(self.PAGES, [("META-INF/encryption.xml", bomb)]), "cannot read"),
                ("huge", book([("big.xhtml", "a" * (21 * 1024 * 1024))]), "too large"), ("no pages", book([]), "No chapters")):
            with self.subTest(name), self.assertRaises(Invalid) as caught:
                intake.read("epub", content)
            self.assertIn(expected, str(caught.exception))
        with self.assertRaises(Invalid) as caught:
            locked = book(self.PAGES, [lock]).replace("\n", "")
            intake.read("epub", locked)
        self.assertIn("copy-protected", str(caught.exception))
