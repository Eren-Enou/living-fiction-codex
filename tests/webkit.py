"""The phone app's walks in real WebKit: Safari on a Mac, or Mobile Safari in the iPhone Simulator.

    python3 -m tests.webkit [--ios]

Needs macOS with `safaridriver --enable` done once. .github/workflows/webkit.yml runs it. A simulator is not a phone:
installing to the Home Screen, the iOS clipboard prompt, the keyboard and the system closing the app are not covered.
"""

import json
import queue
import subprocess
import sys
import threading
import time
import unittest
import urllib.error
import urllib.request

from codex import portable
from codex.sources.demo import load_demo
from tests.phone_browser import Handler, Server
from tests.support import WorldCase
from tests.test_phone_codex import marked

IOS, PORT = "--ios" in sys.argv, 4455


def call(method, path, body=None, wait=300):
    request = urllib.request.Request(f"http://localhost:{PORT}{path}", method=method, headers={"Content-Type": "application/json"},
                                     data=None if body is None else json.dumps(body).encode())
    try:
        with urllib.request.urlopen(request, timeout=wait) as response:
            return json.loads(response.read() or b"{}").get("value")
    except urllib.error.HTTPError as problem:
        raise AssertionError(f"{path}: {problem.read().decode()[:800]}") from None


class WebKit(WorldCase):
    @classmethod
    def setUpClass(cls):
        cls.driver = subprocess.Popen(["safaridriver", "-p", str(PORT)])
        for _ in range(120):  # A Mac that has just started a simulator is slow.
            try:
                call("GET", "/status", wait=5)
                break
            except OSError:
                time.sleep(1)
        wanted = {"browserName": "safari", **({"platformName": "ios", "safari:useSimulator": True, "safari:deviceType": "iPhone"} if IOS else {})}
        cls.session = f"/session/{call('POST', '/session', {'capabilities': {'alwaysMatch': wanted}})['sessionId']}"
        print(call("POST", f"{cls.session}/execute/sync", {"script": "return navigator.userAgent", "args": []}))

    @classmethod
    def tearDownClass(cls):
        try:
            call("DELETE", cls.session)
        finally:
            cls.driver.kill()
            cls.driver.wait()

    def walk(self, *steps):
        with self.conn:
            world = marked(portable.export_everything(self.conn, load_demo(self.conn)))
        world["fiction"]["current_chapter"] = 7
        server = Server(("127.0.0.1", 0), Handler)  # A new port is a new site, with nothing stored.
        server.results, server.offline, server.newer, server.world = queue.Queue(), False, False, world
        threading.Thread(target=server.serve_forever, daemon=True).start()
        self.addCleanup(server.server_close)
        self.addCleanup(server.shutdown)
        for step in steps:
            server.offline, server.newer = "offline" in step, step == "update"
            start = time.time()
            call("POST", f"{self.session}/url", {"url": f"http://localhost:{server.server_port}/test/page.html?run={step}"})
            try:
                result = server.results.get(timeout=150)
            except queue.Empty:
                self.fail(f"{step}: no answer")
            self.assertIsNone(result["error"], f"{step}: {result['error']}")
            print(f"  {step}: {len(result['log'])} checks, {time.time() - start:.0f} s", flush=True)

    def test_daily_use(self):
        self.walk("first", "layout", "bigtext", "offline", "moving", "update")

    def test_someone_new(self):
        self.walk("newcomer")

    def test_taking_things_back(self):
        self.walk("recovery")

    def test_storage_that_fails(self):
        self.walk("trouble")

    def test_codex(self):
        self.walk("codex", "codexoffline")

    def test_discussions(self):
        self.walk("companion", "companionoffline", "companionlayout")

    def test_suggestions(self):
        self.walk("suggestions")

    def test_upgrades(self):
        self.walk("upgrade")
        self.walk("upgradesecond")


if __name__ == "__main__":
    unittest.main(argv=[sys.argv[0], "-v"])
