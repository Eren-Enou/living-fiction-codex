"""Read-write connections and migrations. Knowledge is read through gate.py, not here."""

import sqlite3
from pathlib import Path

# Append a script to migrate; user_version records how many have run.
MIGRATIONS = [Path(__file__).with_name("schema.sql")]


class Invalid(ValueError):
    """The request breaks a rule. The message is shown to the reader."""


class NotFound(LookupError):
    """No such record in this fiction."""


def connect(path):
    conn = sqlite3.connect(path)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON")
    return conn


def migrate(path):
    Path(path).parent.mkdir(parents=True, exist_ok=True)
    conn = connect(path)
    try:
        version = conn.execute("PRAGMA user_version").fetchone()[0]
        if version > len(MIGRATIONS):
            raise RuntimeError("This database was created by a newer version of the application.")
        for number, script in enumerate(MIGRATIONS[version:], version + 1):
            sql = script.read_text(encoding="utf-8")
            conn.executescript(f"BEGIN; {sql}\nPRAGMA user_version = {number}; COMMIT;")
    finally:
        conn.close()
