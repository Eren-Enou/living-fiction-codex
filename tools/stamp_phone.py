"""Write the phone app's file list and version into its service worker. Run after changing anything in phone/.

    uv run python tools/stamp_phone.py

The version is a hash of every file, so installed copies update exactly when something changed.
"""

import hashlib
import json
import re
import sys
from pathlib import Path

PHONE = Path(__file__).resolve().parents[1] / "phone"
NOT_SERVED = {"sw.js", "package.json"}


def stamped():
    source = (PHONE / "sw.js").read_text(encoding="utf-8")
    files = sorted(p.relative_to(PHONE).as_posix() for p in PHONE.rglob("*") if p.is_file() and p.name not in NOT_SERVED)
    lines = [re.sub(r"^const (VERSION|FILES) = .*$", "", source, flags=re.M)]
    digest = hashlib.sha256(lines[0].encode())
    for name in files:
        data = (PHONE / name).read_bytes()
        if not name.endswith(".png"):  # Git may change line endings.
            data = data.replace(b"\r\n", b"\n")
        digest.update(name.encode() + b"\0" + data + b"\0")
    source = re.sub(r"^const VERSION = .*$", f'const VERSION = "{digest.hexdigest()[:12]}";', source, flags=re.M)
    listed = json.dumps(["./", *files])
    return re.sub(r"^const FILES = .*$", lambda _: f"const FILES = {listed};", source, flags=re.M)


if __name__ == "__main__":
    (PHONE / "sw.js").write_text(stamped(), encoding="utf-8", newline="\n")
    sys.exit(0)
