"""Command line: python -m codex [serve | backup | restore FILE]"""

import argparse
import sys
from pathlib import Path

from . import backup
from .db import MIGRATIONS, migrate
from .extraction.local import LocalModel
from .web.api import create_app


def main():
    parser = argparse.ArgumentParser(prog="codex", description="Living Fiction Codex")
    parser.add_argument("command", nargs="?", choices=("serve", "backup", "restore"), default="serve")
    parser.add_argument("file", nargs="?", type=Path,
                        help="where to write the backup (optional), or the backup to restore")
    parser.add_argument("--db", type=Path, default=Path("data/codex.db"), help="database file")
    parser.add_argument("--port", type=int, default=8420)
    parser.add_argument("--local-model", metavar="NAME",
                        help="offer extraction by this model, already installed in Ollama on this computer")
    parser.add_argument("--local-url", default="http://127.0.0.1:11434", help="where Ollama listens")
    parser.add_argument("--local-context", type=int, default=16384, metavar="TOKENS",
                        help="context window to use; larger needs more memory")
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
            local = LocalModel(args.local_model, args.local_url, args.local_context) if args.local_model else None
            create_app(args.db, local).run(host="127.0.0.1", port=args.port)
    except (backup.BackupError, ValueError) as error:
        sys.exit(str(error))


if __name__ == "__main__":
    main()
