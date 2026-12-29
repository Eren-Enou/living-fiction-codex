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

    def test_version_and_demo_are_current(self):
        about = (ROOT / "phone/about.js").read_text(encoding="utf-8")
        version = about.split('VERSION = "')[1].split('"')[0]
        self.assertTrue((ROOT / "CHANGELOG.md").read_text(encoding="utf-8").split("\n## ")[1].startswith(version))
        spec = importlib.util.spec_from_file_location("make_demo", ROOT / "tools" / "make_demo.py")
        demo = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(demo)
        self.assertEqual((ROOT / "phone/demo-story.js").read_text(encoding="utf-8"), demo.story(), "Run: python tools/make_demo.py")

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

    def test_large_text(self):
        self.walk("first", "bigtext")

    def test_someone_new(self):
        self.walk("newcomer")

    def test_taking_things_back(self):
        self.walk("recovery")

    def test_finding_the_next_story(self):
        self.walk("discovery", "discoveryoffline", "discoverylayout")

    def test_upgrade_from_1_0(self):
        self.walk("upgradefourth")

    def test_storage_that_fails(self):
        self.walk("trouble")
