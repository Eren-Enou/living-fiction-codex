from codex.web.api import create_app
from tests.support import WorldCase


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
                           self.http.get(f"{self.base}/world?chapter={n}").json["entries"][0]["facts"]]
        self.assertEqual((facts(40), facts(80)), (["Merchant"], ["Prince"]))
        search = lambda n: self.http.get(f"{self.base}/search?chapter={n}&q=prince").json
        self.assertEqual((search(79), search(80)[0]["name"]), ([], "Corin"))

    def test_every_response_before_the_reveal_is_clean(self):
        entry = self.entry("Corin", 5)
        self.fact(entry, "station", "SECRET", 80)
        self.entry("SECRET", 90)
        with self.conn:
            self.conn.execute("UPDATE chapters SET title = 'SECRET', body = 'SECRET' WHERE number > 40")
        for path in ("/world?chapter=40", "/search?chapter=40&q=secret", "/search?chapter=40&q=corin", ""):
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

    def test_other_websites_are_kept_out(self):
        self.assertEqual(self.http.get("/api/fictions", headers={"Host": "evil.example"}).status_code, 403)
        self.assertEqual(self.http.post(self.base + "/progress", data={"chapter": 1}).status_code, 415)
