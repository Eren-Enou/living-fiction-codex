"""Runs the browser module tests. Node is a development convenience, not a requirement."""

import shutil
import subprocess
import unittest
from pathlib import Path

NODE = shutil.which("node")


@unittest.skipUnless(NODE, "node is not installed")
class Browser(unittest.TestCase):
    def test_modules(self):
        files = sorted(str(p) for p in Path(__file__).parent.glob("*.test.mjs"))
        run = subprocess.run([NODE, "--test", *files], capture_output=True, text=True,
                             encoding="utf-8", timeout=60)
        self.assertEqual(run.returncode, 0, run.stdout + run.stderr)
