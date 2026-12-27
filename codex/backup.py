"""Consistent copies of the database, and putting one back.

Both directions use SQLite's online backup, so they are safe while the application is running.
"""

import os
import sqlite3
from contextlib import closing
from datetime import datetime
from pathlib import Path


class BackupError(RuntimeError):
    """The file cannot be used. The message is shown to the reader."""


def folder(db_path):
    return Path(db_path).resolve().parent / "backups"


def create(db_path, target=None, label=""):
    """Copy the database, check the copy, and return its path. Never overwrites a file."""
    if target is None:
        stamp = datetime.now().strftime("%Y%m%d-%H%M%S-%f")
        target = folder(db_path) / f"{Path(db_path).stem}-{stamp}{label and '-' + label}.db"
    target = Path(target)
    if target.exists():
        raise BackupError(f"{target} already exists.")
    target.parent.mkdir(parents=True, exist_ok=True)
    # Written under another name first, so a file with the final name is always complete.
    partial = target.with_name(target.name + ".partial")
    try:
        with closing(_read_only(db_path)) as source, closing(sqlite3.connect(partial)) as copy:
            source.backup(copy)
        inspect(partial)
        os.replace(partial, target)
    finally:
        partial.unlink(missing_ok=True)
    return target


def inspect(path):
    """Return the schema version of a healthy Codex database, or raise BackupError."""
    if not Path(path).is_file():
        raise BackupError(f"There is no file at {path}.")
    try:
        with closing(_read_only(path)) as conn:
            if conn.execute("PRAGMA integrity_check").fetchone()[0] != "ok":
                raise BackupError(f"{path} is damaged.")
            if conn.execute("PRAGMA foreign_key_check").fetchone():
                raise BackupError(f"{path} contains records that point to missing records.")
            version = conn.execute("PRAGMA user_version").fetchone()[0]
            tables = {r[0] for r in conn.execute("SELECT name FROM sqlite_master WHERE type = 'table'")}
    except sqlite3.DatabaseError as error:
        raise BackupError(f"{path} is not a readable database.") from error
    if version < 1 or not {"fictions", "assertions"} <= tables:
        raise BackupError(f"{path} is not a Codex database.")
    return version


def restore(source, db_path, newest_version):
    """Replace the database's contents. Returns the backup made of what was there, if anything."""
    if Path(source).resolve() == Path(db_path).resolve():
        raise BackupError("That file is the current database.")
    if inspect(source) > newest_version:
        raise BackupError(f"{source} was created by a newer version of the application.")
    replaced = create(db_path, label="before-restore") if Path(db_path).exists() else None
    Path(db_path).parent.mkdir(parents=True, exist_ok=True)
    with closing(_read_only(source)) as saved, closing(sqlite3.connect(db_path)) as live:
        saved.backup(live)
    return replaced


def _read_only(path):
    return sqlite3.connect(f"{Path(path).resolve().as_uri()}?mode=ro", uri=True)
