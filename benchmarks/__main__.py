"""Measure the application on the large world: python -m benchmarks [--db FILE to keep it]"""

import argparse
import gzip
import json
import statistics
import tempfile
import time
from pathlib import Path

from benchmarks.world import CHAPTERS, build
from codex.db import migrate
from codex.web.api import create_app


def measure(http, url, rounds=7):
    times = []
    for _ in range(rounds):
        start = time.perf_counter()
        response = http.get(url)
        data = response.data
        times.append(1000 * (time.perf_counter() - start))
        assert response.status_code == 200, (url, data[:200])
    return statistics.median(times), max(times), len(data), len(gzip.compress(data))


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--db", type=Path)
    args = parser.parse_args()
    with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as folder:
        path = args.db or Path(folder) / "large.db"
        if path.exists():
            parser.error(f"{path} already exists")
        migrate(path)
        fiction = build(path)
        http = create_app(path).test_client()
        base = f"/api/fictions/{fiction}"
        print(f"{'request':34}{'median ms':>10}{'worst ms':>10}{'KB':>9}{'KB gzip':>9}")
        entry = json.loads(http.get(f"{base}/world").data)["entries"][0]["id"]
        for label, url in (
                ("library", "/api/fictions"), (f"world, chapter {CHAPTERS}", f"{base}/world"),
                ("world, chapter 250", f"{base}/world?chapter=250"),
                ("world, chapter 20", f"{base}/world?chapter=20"),
                ("refresher", f"{base}/world?view=refresher"),
                ("one entry", f"{base}/world?view=entry&id={entry}"),
                ("relationships", f"{base}/world?view=relationships"),
                ("timeline, everything", f"{base}/world?view=timeline&all=1"),
                ("theories and notes", f"{base}/world?view=thoughts"),
                ("one chapter", f"{base}/world?view=chapter&id=450"),
                ("review queue", f"{base}/world?view=review"),
                ("search, a name", f"{base}/search?q=bram"), ("search, a common word", f"{base}/search?q=the"),
                ("search, nothing found", f"{base}/search?q=zzz"),
                ("extraction request, chapter 450", f"{base}/chapters/450/request")):
            median, worst, size, small = measure(http, url)
            print(f"{label:34}{median:10.0f}{worst:10.0f}{size / 1024:9.0f}{small / 1024:9.0f}")
        parts = json.loads(http.get(f"{base}/world").data)
        print("\nLargest parts of the world response (KB):", ", ".join(
            f"{k} {n / 1024:.0f}" for k, n in sorted(((k, len(json.dumps(v))) for k, v in parts.items()),
                                                     key=lambda x: -x[1])[:6]))


if __name__ == "__main__":
    main()
