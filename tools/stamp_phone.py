"""Write the phone app's file list and version into its service worker. Run after changing anything in phone/.

    uv run python tools/stamp_phone.py

The version is a hash of every file, so installed copies update exactly when something changed. Each file is
listed with its own hash, so a copy fetched while a new version is being published is refused, not mixed in.
"""

import base64
import hashlib
import json
import re
from pathlib import Path

PHONE = Path(__file__).resolve().parents[1] / "phone"
NOT_SERVED = {"sw.js", "package.json"}


def stamped():
    source = (PHONE / "sw.js").read_text(encoding="utf-8")
    files = {}
    for path in sorted(p for p in PHONE.rglob("*") if p.is_file() and p.name not in NOT_SERVED):
        # .gitattributes keeps line endings the same everywhere, which these hashes rely on.
        files[path.relative_to(PHONE).as_posix()] = "sha256-" + base64.b64encode(hashlib.sha256(path.read_bytes()).digest()).decode()
    files = {"./": files["index.html"], **files}
    rest = re.sub(r"^const (VERSION|FILES) = .*$", "", source, flags=re.M)
    version = hashlib.sha256((rest + json.dumps(files)).encode()).hexdigest()[:12]
    source = re.sub(r"^const VERSION = .*$", f'const VERSION = "{version}";', source, flags=re.M)
    return re.sub(r"^const FILES = .*$", lambda _: f"const FILES = {json.dumps(files)};", source, flags=re.M)


if __name__ == "__main__":
    (PHONE / "sw.js").write_text(stamped(), encoding="utf-8", newline="\n")
