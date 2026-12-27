"""Run the application: python -m codex"""

import argparse
from pathlib import Path

from .db import migrate
from .web.api import create_app


def main():
    parser = argparse.ArgumentParser(prog="codex", description="Living Fiction Codex")
    parser.add_argument("--db", type=Path, default=Path("data/codex.db"), help="database file")
    parser.add_argument("--port", type=int, default=8420)
    args = parser.parse_args()
    migrate(args.db)
    create_app(args.db).run(host="127.0.0.1", port=args.port)


if __name__ == "__main__":
    main()
