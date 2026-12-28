"""Years of reading on the phone: 300 titles, 20,000 sittings, 5,000 entries, 2,000 discussions, a story of 10,000 records.

    uv run python -m tests.test_phone_scale   # prints the times
"""

import tempfile
import unittest
from pathlib import Path

from benchmarks.world import build
from codex import portable
from codex.db import connect, migrate
from tests.phone_browser import BROWSER, BrowserCase


@unittest.skipUnless(BROWSER, "neither Edge nor Chrome is installed")
class PhoneScale(BrowserCase):
    report = False

    def test_large_library(self):
        with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as folder:
            path = Path(folder) / "large.db"
            migrate(path)
            fiction, conn = build(path, body_words=5), connect(path)
            world = portable.export_everything(conn, fiction)
            conn.close()
        logs = self.walk("large", world=world)
        if self.report:
            print(*logs["large"], sep="\n")


if __name__ == "__main__":
    PhoneScale.report = True
    unittest.main()
