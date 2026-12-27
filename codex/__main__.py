"""Command line: python -m codex [serve | backup | restore FILE]"""

import argparse
import sys
from pathlib import Path

from . import backup
from .db import MIGRATIONS, migrate
from .web.api import create_app


def main():
    parser = argparse.ArgumentParser(prog="codex", description="Living Fiction Codex")
    parser.add_argument("command", nargs="?", choices=("serve", "backup", "restore"), default="serve")
    parser.add_argument("file", nargs="?", type=Path,
                        help="where to write the backup (optional), or the backup to restore")
    parser.add_argument("--db", type=Path, default=Path("data/codex.db"), help="database file")
    parser.add_argument("--port", type=int, default=8420)
    args = parser.parse_args()
    try:
        if args.command == "backup":
            if not args.db.exists():
                sys.exit(f"There is no database at {args.db}.")
            print(f"Backed up to {backup.create(args.db, args.file)}")
        elif args.command == "restore":
            if not args.file:
                parser.error("restore needs the backup file")
            replaced = backup.restore(args.file, args.db, len(MIGRATIONS))
            migrate(args.db)
            print(f"Restored {args.file}." + (f" The previous data is in {replaced}." if replaced else ""))
        else:
            migrate(args.db)
            create_app(args.db).run(host="127.0.0.1", port=args.port)
    except backup.BackupError as error:
        sys.exit(str(error))


if __name__ == "__main__":
    main()
