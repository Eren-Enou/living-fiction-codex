"""Write the phone's demo story from the desktop's synthetic one. Run after changing codex/sources/demo.py.

    uv run python tools/make_demo.py
"""

import json
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from codex import db, portable  # noqa: E402
from codex.sources.demo import load_demo  # noqa: E402

TARGET, WHEN, READ = ROOT / "phone" / "demo-story.js", "2026-01-01 12:00:00", 6


def story():
    """The whole story, read to chapter 6: what comes later appears as the reader taps on."""
    with tempfile.TemporaryDirectory() as folder:
        path = Path(folder) / "demo.db"
        db.migrate(path)
        conn = db.connect(path)
        try:
            with conn:
                fiction = load_demo(conn)
            document = portable.export_everything(conn, fiction)
        finally:
            conn.close()
    document["fiction"] |= {"author": "A made-up story", "current_chapter": READ}
    tables = document["tables"]
    # The phone has its own journal and sittings, and never shows chapter text.
    document["tables"] = {t: [{k: WHEN if k.endswith("_at") and v else v for k, v in row.items() if k != "body"} for row in rows]
                          for t, rows in tables.items() if rows and t not in ("notes", "reading_sessions")}
    return ("// Written by tools/make_demo.py from the desktop's synthetic story. Do not edit.\n"
            f"export default {json.dumps(document, ensure_ascii=False)};\n")


if __name__ == "__main__":
    TARGET.write_text(story(), encoding="utf-8", newline="\n")
