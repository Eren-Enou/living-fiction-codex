"""The optional local model, against a stand-in server. No model is needed or contacted."""

import json
import threading
from http.server import BaseHTTPRequestHandler, HTTPServer

from codex import authoring
from codex.db import Invalid
from codex.extraction import build_request
from codex.extraction.local import LocalModel
from codex.web.api import create_app
from tests.support import WorldCase
from tests.test_extraction import document


class Local(WorldCase):
    def setUp(self):
        super().setUp()
        self.seen, self.models = [], [{"name": "small:latest"}]
        self.answer = {"message": {"content": json.dumps(document(10, entities=[{"key": "c", "kind": "item", "name": "Cup"}]))}, "done_reason": "stop"}
        self.status, self.headers = 200, {}
        case = self

        class Server(BaseHTTPRequestHandler):
            def reply(self, value):
                self.send_response(case.status)
                for k, v in case.headers.items():
                    self.send_header(k, v)
                self.end_headers()
                self.wfile.write(json.dumps(value).encode())

            def do_GET(self):
                case.seen.append((self.path, None))
                self.reply({"models": case.models})

            def do_POST(self):
                case.seen.append((self.path, json.loads(self.rfile.read(int(self.headers["Content-Length"])))))
                self.reply(case.answer)

            def log_message(self, *_):
                pass

        server = HTTPServer(("127.0.0.1", 0), Server)
        threading.Thread(target=server.serve_forever, daemon=True).start()
        self.addCleanup(server.server_close)
        self.addCleanup(server.shutdown)
        self.url = f"http://127.0.0.1:{server.server_port}"
        with self.conn:
            authoring.set_chapter(self.conn, self.fiction, 10, {"body": "STORY of a cup."})
        self.request = build_request(self.path, {"id": self.fiction, "title": "Test"}, 10)

    def sent_story(self):
        return "STORY" in json.dumps(self.seen)

    def test_answer_goes_to_the_review_queue(self):
        http = create_app(self.path, LocalModel("small", self.url)).test_client()
        base = f"/api/fictions/{self.fiction}"
        self.assertEqual(http.get(f"{base}/chapters/10/request").json["extractors"], [{"id": "local", "name": "local model small"}])
        self.assertEqual(self.seen, [])  # Offering it contacts nothing.
        self.assertEqual(http.post(f"{base}/chapters/10/extract", json={"extractor": "local"}).status_code, 201)
        body = self.seen[-1][1]
        self.assertEqual((body["stream"], body["options"]["num_ctx"]), (False, 16384))
        world = http.get(f"{base}/world?view=review").json
        self.assertEqual((world["entries"], world["view"]["batch"]["extractor"]), ([], "local model small"))

    def test_failure_is_kept_for_retry_and_cleared_by_success(self):
        http = create_app(self.path, LocalModel("small", self.url)).test_client()
        base, good = f"/api/fictions/{self.fiction}", self.answer
        self.answer = {"message": {"content": "I cannot do that."}}
        self.assertEqual(http.post(f"{base}/chapters/10/extract", json={"extractor": "local"}).status_code, 400)
        world = http.get(f"{base}/world").json
        self.assertEqual(world["processing"]["chapters"]["10"], "failed")
        self.assertIn("No JSON", next(c for c in world["chapters"] if c["number"] == 10)["processing_error"])
        self.answer = good
        http.post(f"{base}/chapters/10/extract", json={"extractor": "local"})
        self.assertEqual(http.get(f"{base}/world").json["processing"]["chapters"]["10"], "review")

    def test_only_this_computer_is_accepted(self):
        for url in ("http://example.com:11434", "https://ollama.com", "http://127.0.0.1.evil.example", "ftp://127.0.0.1", "http://192.168.1.5:11434"):
            with self.subTest(url), self.assertRaises(ValueError):
                LocalModel("small", url)
        for name in ("", "big:cloud", "big:120b-cloud"):
            with self.subTest(name), self.assertRaises(ValueError):
                LocalModel(name, self.url)

    def test_story_is_not_sent_unless_the_model_is_really_here(self):
        for models in ([], [{"name": "other:latest"}], [{"name": "small:latest", "remote_host": "https://ollama.com"}],
                       [{"name": "small:latest", "remote_model": "small"}], None):
            self.models = models
            with self.subTest(models), self.assertRaises(Invalid):
                LocalModel("small", self.url).extract(self.request)
            self.assertFalse(self.sent_story())

    def test_redirects_are_not_followed(self):
        self.status, self.headers = 302, {"Location": self.url + "/elsewhere"}
        with self.assertRaises(Invalid):
            LocalModel("small", self.url).extract(self.request)
        self.assertEqual(len(self.seen), 1)

    def test_long_chapters_are_refused_rather_than_cut(self):
        with self.assertRaises(Invalid) as caught:
            LocalModel("small", self.url, context=4500).extract(self.request)
        self.assertIn("tokens", str(caught.exception))
        self.assertEqual(self.seen, [])

    def test_bad_answers_are_explained(self):
        for answer in ({"done_reason": "length", "message": {"content": "{"}}, {"message": {}}, {}, [1]):
            self.answer = answer
            with self.subTest(answer), self.assertRaises(Invalid):
                LocalModel("small", self.url).extract(self.request)
        with self.assertRaises(Invalid) as caught:
            LocalModel("small", "http://127.0.0.1:9").extract(self.request)
        self.assertIn("not answering", str(caught.exception))
