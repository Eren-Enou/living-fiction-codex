"""Runs the phone app in a real browser. Skipped where neither Edge nor Chrome is installed."""

import importlib.util
import unittest

from tests.phone_browser import BROWSER, ROOT, BrowserCase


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

    def test_only_one_module_reads_story_records(self):
        """Screens get views from codex.js. What is stored holds chapters the reader has not reached."""
        for path in (ROOT / "phone").glob("*.js"):
            text = path.read_text(encoding="utf-8")
            with self.subTest(path.name):
                if path.name not in ("codex.js", "store.js", "db.js"):
                    self.assertNotRegex(text, r'from "\./db\.js"|\bload(One)?\(')
                if path.name not in ("codex.js", "knowledge.js"):
                    self.assertNotRegex(text, r"\b(gather|look)\(")


@unittest.skipUnless(BROWSER, "neither Edge nor Chrome is installed")
class Phone(BrowserCase):
    def test_daily_use(self):
        self.walk("first", "layout", "offline", "moving", "update")
