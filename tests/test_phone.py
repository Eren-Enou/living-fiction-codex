"""Runs the phone app in a real browser at phone sizes. Skipped where neither Edge nor Chrome is installed."""

import importlib.util
import json
import mimetypes
import queue
import shutil
import subprocess
import tempfile
import threading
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


class Files(unittest.TestCase):
    def test_service_worker_is_stamped(self):
        """An unstamped change would never reach an installed copy."""
        spec = importlib.util.spec_from_file_location("stamp_phone", ROOT / "tools" / "stamp_phone.py")
        stamp = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(stamp)
        self.assertEqual((ROOT / "phone/sw.js").read_text(encoding="utf-8"), stamp.stamped(),
                         "Run: python tools/stamp_phone.py")

    def test_nothing_is_loaded_from_elsewhere(self):
        for path in (ROOT / "phone").rglob("*.js"):
            text = path.read_text(encoding="utf-8")
            with self.subTest(path.name):
                self.assertNotIn("innerHTML", text)
                if path.name != "sw.js":
                    self.assertNotRegex(text, r"\bfetch\(|XMLHttpRequest|sendBeacon|WebSocket")


class Handler(BaseHTTPRequestHandler):
    def do_GET(self):
        path = self.path.split("?")[0]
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
        self.send_response(200)
        kind = {".js": "text/javascript", ".webmanifest": "application/manifest+json"}.get(file.suffix)
        self.send_header("Content-Type", kind or mimetypes.guess_type(file.name)[0] or "application/octet-stream")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_POST(self):
        self.server.results.put(json.loads(self.rfile.read(int(self.headers["Content-Length"]))))
        self.send_response(204)
        self.end_headers()

    def log_message(self, *args):
        pass


class Server(ThreadingHTTPServer):
    daemon_threads = True

    def handle_error(self, request, client_address):
        pass  # Connections cut on purpose.


@unittest.skipUnless(BROWSER, "neither Edge nor Chrome is installed")
class Phone(unittest.TestCase):
    def test_daily_use(self):
        """Each step starts the browser again with the same profile, so data has to come from storage."""
        server = Server(("127.0.0.1", 0), Handler)
        server.results, server.offline, server.newer = queue.Queue(), False, False
        threading.Thread(target=server.serve_forever, daemon=True).start()
        self.addCleanup(server.server_close)
        self.addCleanup(server.shutdown)
        with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as profile:
            for step in ("first", "layout", "offline", "moving", "update"):
                server.offline, server.newer = step == "offline", step == "update"
                with self.subTest(step):
                    result = self.browse(server, profile, step)
                    self.assertIsNone(result["error"], f"{step}: {result['error']}")
                    self.assertTrue(result["log"])

    def browse(self, server, profile, step):
        url = f"http://localhost:{server.server_port}/test/page.html?run={step}"
        browser = subprocess.Popen(
            [BROWSER, "--headless=new", "--disable-gpu", "--no-first-run", "--disable-sync", f"--user-data-dir={profile}",
             "--window-size=500,1000", "--remote-debugging-port=0", url],
            stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        try:
            return server.results.get(timeout=60)
        except queue.Empty:
            self.fail(f"{step}: the browser did not answer")
        finally:
            browser.kill()
            browser.wait()
