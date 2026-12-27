import json
from pathlib import Path

from codex import library
from codex.web.api import create_app
from tests.support import WorldCase


VIEWS = ("refresher", f"entry&id=1", "relationships", "timeline", "thoughts", "review", "chapter&id=40",
         "chapter&id=41", "chapter&id=90")


class Api(WorldCase):
    def setUp(self):
        super().setUp()
        self.http = create_app(self.path).test_client()
        self.base = f"/api/fictions/{self.fiction}"

    def post(self, path, **data):
        return self.http.post(self.base + path, json=data)

    def test_a_reader_builds_and_revisits_a_world(self):
        created = self.http.post("/api/fictions", json={"title": "New", "current_chapter": 80})
        self.base = f"/api/fictions/{created.json['id']}"
        entry = self.post("/entries", kind="character", name="Corin", introduced_in=5).json["id"]
        old = self.post("/assertions", kind="fact", subject_id=entry, predicate="occupation",
                        value="Merchant", known_from=5).json["id"]
        self.post("/assertions", kind="fact", subject_id=entry, predicate="station", value="Prince",
                  known_from=80, links=[{"target_id": old, "mode": "corrected"}])
        facts = lambda n: [f["value"] for f in
                           self.http.get(f"{self.base}/world?chapter={n}&view=entry&id={entry}").json["view"]["history"]
                           if f["kind"] == "fact" and f["state"] == "current"]
        self.assertEqual((facts(40), facts(80)), (["Merchant"], ["Prince"]))
        search = lambda n: self.http.get(f"{self.base}/search?chapter={n}&q=prince").json["results"]
        self.assertEqual((search(79), search(80)[0]["name"]), ([], "Corin"))

    def test_every_response_before_the_reveal_is_clean(self):
        entry = self.entry("Corin", 5)
        self.fact(entry, "station", "SECRET", 80)
        self.entry("SECRET", 90)
        with self.conn:
            self.conn.execute("UPDATE chapters SET title = 'SECRET', body = 'SECRET' WHERE number > 40")
        for path in ("/world?chapter=40", *(f"/world?chapter=40&all=1&view={v}" for v in VIEWS), "/search?chapter=40&q=secret", "/search?chapter=40&q=corin", ""):
            self.assertNotIn("SECRET", self.http.get(self.base + path).text)
        self.assertNotIn("SECRET", self.http.get("/api/fictions").text)
        self.assertIn("SECRET", self.http.get(self.base + "/world").text)

    def test_past_progress_is_refused(self):
        self.assertEqual(self.http.get(self.base + "/world?chapter=101").status_code, 400)
        self.assertEqual(self.post("/progress", chapter=101).status_code, 200)
        self.assertEqual(self.http.get(self.base + "/world?chapter=101").status_code, 200)

    def test_delete_and_restore(self):
        entry = self.entry("A", 1)
        count = lambda: len(self.http.get(self.base + "/world").json["entries"])
        self.http.delete(f"{self.base}/entries/{entry}", json={})
        self.assertEqual(count(), 0)
        self.post(f"/entries/{entry}/restore")
        self.assertEqual(count(), 1)

    def test_errors_are_json(self):
        for response, status in ((self.http.get("/api/fictions/999/world"), 404),
                                 (self.http.get(self.base + "/world?chapter=x"), 400),
                                 (self.post("/entries", kind="character"), 400),
                                 (self.post("/entries", kind="character", name=5), 400),
                                 (self.post("/assertions", kind="fact", subject_id=[1]), 404),
                                 (self.http.get("/nope"), 404)):
            self.assertEqual(response.status_code, status)
            self.assertTrue(response.json["error"])

    def test_extract_review_and_reverse(self):
        with self.conn:
            library.set_progress(self.conn, self.fiction, 3)
        chapter = f"{self.base}/chapters/3"
        self.post("/chapters/3/record", title="Three", body="Mara steals the cup.", note="Hm.")
        asked = self.http.get(chapter + "/request").json
        self.assertIn("Mara steals the cup.", asked["prompt"])
        self.assertEqual(asked["extractors"], [])
        self.assertFalse(asked["size"]["large"])
        self.assertNotIn("Hm.", asked["prompt"])
        self.assertIn("Hm.", self.http.get(chapter + "/request?notes=1").json["prompt"])
        response = json.dumps({"format": "codex-proposals", "version": 1, "fiction": "Test", "chapter": 3,
                               "entities": [{"key": "m", "kind": "character", "name": "Mara"}],
                               "facts": [{"entry": "m", "label": "crime", "text": "Theft", "basis": "narrative"}]})
        self.assertEqual(len(self.post("/chapters/3/preview", response=response).json["proposals"]), 2)
        self.assertEqual(self.http.get(self.base + "/world?view=review").json["view"]["batches"], [])
        first = self.post("/chapters/3/import", response=response)
        again = self.post("/chapters/3/import", response=response)
        self.assertEqual((first.status_code, again.status_code, again.json["new"]), (201, 200, False))
        self.assertEqual(self.http.get("/api/fictions").json[0]["to_review"], 2)
        batch = self.http.get(self.base + "/world?view=review").json["view"]["batch"]
        ids = [p["id"] for p in batch["proposals"]]
        refused = self.post("/proposals/accept", ids=ids[1:])
        self.assertEqual((refused.status_code, len(refused.json["details"])), (400, 1))
        self.http.patch(f"{self.base}/proposals/{ids[1]}", json={"value": "Petty theft"})
        self.assertEqual(self.post("/proposals/accept", ids=ids).status_code, 200)
        world = self.http.get(self.base + "/world").json
        self.assertEqual(world["entries"][0]["gist"], "Petty theft")
        self.assertEqual(world["processing"], {"chapters": {"3": "done"}, "to_review": 0})
        self.assertEqual(self.http.get(self.base + "/world?chapter=2").json["entries"], [])
        self.post(f"/batches/{batch['id']}/reverse")
        self.assertEqual(self.http.get(self.base + "/world").json["entries"], [])

    def test_bad_extraction_input_is_explained(self):
        for path, data in (("/chapters/3/import", {}), ("/chapters/3/import", {"response": 5}),
                           ("/chapters/3/preview", {"response": "x"}), ("/chapters/3/extract", {"extractor": ["x"]}),
                           ("/chapters/3/extract", {"extractor": "demo"}), ("/proposals/accept", {}),
                           ("/proposals/accept", {"ids": ["1"]}), ("/proposals/reject", {"ids": []}),
                           ("/chapters/3/record", {"developments": "x"}),
                           ("/chapters/3/record", {"source_url": "javascript:x"})):
            with self.subTest(path, data=data):
                answer = self.post(path, **data)
                self.assertEqual(answer.status_code, 400)
                self.assertTrue(answer.json["error"])

    def test_library_counts_respect_progress(self):
        response = {"format": "codex-proposals", "version": 1, "fiction": "Test", "chapter": 90,
                    "entities": [{"key": "m", "kind": "character", "name": "Mara"}]}
        self.post("/chapters/90/import", response=response)
        self.assertEqual(self.http.get("/api/fictions").json[0]["to_review"], 1)
        self.post("/progress", chapter=50)
        self.assertEqual(self.http.get("/api/fictions").json[0]["to_review"], 0)
        self.assertNotIn("90", self.http.get(self.base + "/world").text)

    def test_demos_and_backup(self):
        ids = self.http.post("/api/demo", json={}).json["ids"]
        counts = {f["id"]: f["to_review"] for f in self.http.get("/api/fictions").json}
        self.assertEqual([counts[i] > 0 for i in ids], [False, True])
        made = self.http.post("/api/backup", json={})
        self.assertEqual((made.status_code, Path(made.json["file"]).is_file()), (201, True))

    def test_unreadable_bodies_are_refused(self):
        for raw in ("", "[1]", "{", '{"title": ' * 5000, '{"title": "\\ud800"}', '{"title": ' + "9" * 5000 + "}"):
            with self.subTest(raw[:20]):
                answer = self.http.post("/api/fictions", data=raw, content_type="application/json")
                self.assertEqual(answer.status_code, 400)
                self.assertTrue(answer.json["error"])

    def test_malformed_ids_and_links_are_refused(self):
        entry = self.entry("A", 1)
        fact = {"kind": "fact", "subject_id": entry, "predicate": "x", "value": "y", "known_from": 2}
        for extra in ({"links": "abc"}, {"links": [5]}, {"links": {"a": 1}}, {"links": [{}]},
                      {"subject_id": 2**70}, {"subject_id": True}):
            with self.subTest(extra):
                self.assertIn(self.post("/assertions", **{**fact, **extra}).status_code, (400, 404))
        self.assertEqual(self.post("/assertions", **fact, links=None).status_code, 201)
        self.assertEqual(self.http.get(f"/api/fictions/{2**70}/world").status_code, 404)

    def test_removed_fiction_cannot_be_changed(self):
        entry = self.entry("A", 1)
        old = self.fact(entry, "x", "y", 2)
        new = self.fact(entry, "x", "z", 3, links=[{"target_id": old, "mode": "changed"}])
        self.http.delete(self.base, json={})
        for method, path in (("PATCH", f"/assertions/{old}"), ("DELETE", f"/assertions/{old}"),
                             ("DELETE", f"/assertions/{new}/links/{old}"), ("PATCH", f"/entries/{entry}"),
                             ("DELETE", f"/entries/{entry}"), ("PUT", "/chapters/3")):
            with self.subTest(path):
                self.assertEqual(self.http.open(self.base + path, method=method, json={}).status_code, 404)

    def test_answers_say_which_view_they_belong_to(self):
        for path in ("/world?chapter=7", "/search?chapter=7&q=a"):
            answer = self.http.get(self.base + path).json
            self.assertEqual((answer["fiction_id"], answer["chapter"]), (self.fiction, 7))

    def test_other_websites_are_kept_out(self):
        self.assertEqual(self.http.get("/api/fictions", headers={"Host": "evil.example"}).status_code, 403)
        self.assertEqual(self.http.post(self.base + "/progress", data={"chapter": 1}).status_code, 415)
