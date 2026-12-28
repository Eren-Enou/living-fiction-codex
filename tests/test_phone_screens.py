"""The codex on the phone, in a real browser: no screen shows the future, at any point, with or without a connection."""

import unittest

from codex import portable
from codex.sources.demo import load_demo
from tests.phone_browser import BROWSER, BrowserCase
from tests.support import WorldCase
from tests.test_phone_codex import marked


@unittest.skipUnless(BROWSER, "neither Edge nor Chrome is installed")
class PhoneCodexScreens(BrowserCase, WorldCase):
    def test_codex(self):
        self.walk("codex", "codexoffline", world=self.seven())  # The file goes on to chapter 12.

    def seven(self):
        with self.conn:
            fiction = load_demo(self.conn)
        world = marked(portable.export_everything(self.conn, fiction))
        world["fiction"]["current_chapter"] = 7
        return world

    def test_discussions(self):
        self.walk("companion", "companionoffline", "companionlayout", world=self.seven())

    def test_suggestions(self):
        self.walk("suggestions", world=self.seven())

    def test_upgrade_from_the_first_version(self):
        self.walk("upgrade")

    def test_upgrade_from_the_second_version(self):
        self.walk("upgradesecond")
