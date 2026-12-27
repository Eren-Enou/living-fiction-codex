"""Read-write connections and migrations. Knowledge is read through gate.py, not here."""

import sqlite3
from pathlib import Path

from . import backup

# Append a script to migrate; user_version records how many have run.
MIGRATIONS = [Path(__file__).with_name(name) for name in (
    "schema.sql", "schema_002_extraction.sql", "schema_003_daily_use.sql")]


class Invalid(ValueError):
    """The request breaks a rule. The message, and any details, are shown to the reader."""

    def __init__(self, message, details=()):
        super().__init__(message)
        self.details = list(details)


class NotFound(LookupError):
    """No such record in this fiction."""


def connect(path):
    conn = sqlite3.connect(path)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON")
    return conn


def migrate(path):
    """Bring the database up to date, after backing it up if it holds anything."""
    Path(path).parent.mkdir(parents=True, exist_ok=True)
    conn = connect(path)
    try:
        version = conn.execute("PRAGMA user_version").fetchone()[0]
        if version > len(MIGRATIONS):
            raise RuntimeError("This database was created by a newer version of the application.")
        if 0 < version < len(MIGRATIONS):
            backup.create(path, label=f"before-v{len(MIGRATIONS)}")
        for number, script in enumerate(MIGRATIONS[version:], version + 1):
            sql = script.read_text(encoding="utf-8")
            conn.executescript(f"BEGIN; {sql}\nPRAGMA user_version = {number}; COMMIT;")
    finally:
        conn.close()
