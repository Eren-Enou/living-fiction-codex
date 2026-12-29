"""A real browser for the phone app's tests, at phone sizes. See tests/phone/checks.js for what it does."""

import json
import mimetypes
import queue
import shutil
import subprocess
import tempfile
import threading
import time
import unittest
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
PLACES = {"/app/": ROOT / "phone", "/test/": ROOT / "tests" / "phone"}
BROWSER = next((p for p in [
    *(shutil.which(n) for n in ("msedge", "google-chrome", "chromium", "chrome")),
    *(f"{base}/{path}" for base in ("C:/Program Files (x86)", "C:/Program Files")
      for path in ("Microsoft/Edge/Application/msedge.exe", "Google/Chrome/Application/chrome.exe")),
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
] if p and Path(p).exists()), None)


class Handler(BaseHTTPRequestHandler):
    def do_GET(self):
        path = self.path.split("?")[0]
        self.server.asked.append((time.time(), path))
        if path == "/test/world.json":
            return self.answer(json.dumps(self.server.world).encode(), "application/json")
        for prefix, folder in PLACES.items():
            if path.startswith(prefix):
                break
        else:
            return self.send_error(404)
        if prefix == "/app/" and self.server.offline:
            self.close_connection = True
            return self.connection.close()
        file = (folder / (path[len(prefix):] or "index.html")).resolve()
        if folder not in file.parents or not file.is_file():
            return self.send_error(404)
        body = file.read_bytes()
        if file.name == "sw.js" and self.server.newer:
            body = body.replace(b'const VERSION = "', b'const VERSION = "newer-')
        kind = {".js": "text/javascript", ".webmanifest": "application/manifest+json"}.get(file.suffix)
        self.answer(body, kind or mimetypes.guess_type(file.name)[0] or "application/octet-stream")

    def answer(self, body, kind):
        self.send_response(200)
        self.send_header("Content-Type", kind)
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_POST(self):
        body = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
        if "beat" in body:
            self.server.beats.append((time.time(), body["beat"]))
        else:
            self.server.results.put(body)
        self.send_response(204)
        self.end_headers()

    def log_message(self, *args):
        pass


class Server(ThreadingHTTPServer):
    daemon_threads = True
    request_queue_size = 128  # The offline copy asks for every file at once, and the usual 5 may turn some away.

    def __init__(self, *args):
        super().__init__(*args)
        self.asked, self.beats = [], []

    def answer_to(self, step, wait):
        """An answer sent twice must not be taken for that of the next step."""
        end = time.time() + wait
        while True:
            result = self.results.get(timeout=max(0, end - time.time()))
            if result["run"] == step:
                return result

    def handle_error(self, request, client_address):
        pass  # Connections cut on purpose.


class BrowserCase(unittest.TestCase):
    def walk(self, *steps, world=None):
        """Each step starts the browser again with the same profile, so data has to come from storage."""
        logs = {}
        server = Server(("127.0.0.1", 0), Handler)
        server.results, server.offline, server.newer, server.world = queue.Queue(), False, False, world
        threading.Thread(target=server.serve_forever, daemon=True).start()
        self.addCleanup(server.server_close)
        self.addCleanup(server.shutdown)
        profile = tempfile.mkdtemp()
        # Edge may hold a file for a moment after it was stopped. TemporaryDirectory would fail the test for that.
        self.addCleanup(shutil.rmtree, profile, ignore_errors=True)
        for step in steps:
            server.offline, server.newer = "offline" in step, step == "update"
            with self.subTest(step):
                result = self.browse(server, profile, step)
                self.assertIsNone(result["error"], f"{step}: {result['error']}")
                self.assertTrue(result["log"])
                logs[step] = result["log"]
        return logs

    def browse(self, server, profile, step):
        # Not localhost: the browser tries IPv6 first, which costs a quarter of a second for every file.
        url = f"http://127.0.0.1:{server.server_port}/test/page.html?run={step}"
        browser = subprocess.Popen(
            [BROWSER, "--headless=new", "--disable-gpu", "--no-first-run", "--disable-sync", f"--user-data-dir={profile}",
             "--window-size=500,1000", "--remote-debugging-port=0", url],
            stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        try:
            return server.answer_to(step, 60)
        except queue.Empty:
            self.fail(f"{step}: the browser did not answer")
        finally:
            browser.kill()
            browser.wait()
