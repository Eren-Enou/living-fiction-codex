"""Fictions and reading progress."""

from urllib.parse import urlsplit

from .db import Invalid, NotFound

STATUSES = ("reading", "paused", "completed", "dropped", "planned")
FIELDS = ("title", "author", "cover_url", "source_url", "status")

_SELECT = """
    SELECT f.id, f.title, f.author, f.cover_url, f.source_url, f.status, f.current_chapter,
           (SELECT max(read_at) FROM reading_sessions s WHERE s.fiction_id = f.id) AS last_read_at
    FROM fictions f WHERE f.deleted_at IS NULL"""


def whole_number(value, label):
    if isinstance(value, bool) or not isinstance(value, int) or not 0 <= value <= 1_000_000:
        raise Invalid(f"{label} must be a whole number, 0 or higher.")
    return value


def text(value, label, required=False):
    if not isinstance(value, str):
        raise Invalid(f"{label} must be text.")
    value = value.strip()
    if required and not value:
        raise Invalid(f"{label} is required.")
    return value


def web_link(value, label="Link"):
    value = text(value, label)
    if value:
        try:
            parts = urlsplit(value)
        except ValueError:
            parts = None
        if not parts or parts.scheme not in ("http", "https") or not parts.netloc:
            raise Invalid("Links must start with http:// or https://.")
    return value


def _clean(data):
    clean = {k: text(data[k], k.replace("_", " ").capitalize(), k == "title")
             for k in FIELDS if k in data}
    if clean.get("status", "planned") not in STATUSES:
        raise Invalid("Unknown reading status.")
    for key in ("cover_url", "source_url"):
        if key in clean:
            web_link(clean[key])
    return clean


def list_fictions(conn):
    return [dict(r) for r in conn.execute(
        _SELECT + " ORDER BY last_read_at IS NULL, last_read_at DESC, f.title COLLATE NOCASE")]


def get_fiction(conn, fiction_id):
    row = conn.execute(_SELECT + " AND f.id = ?", (fiction_id,)).fetchone()
    if row is None:
        raise NotFound("That fiction is not in your library.")
    # Which chapters were recorded in one go. Like progress, this says nothing about the story.
    checkpoints = [dict(r) for r in conn.execute(
        "SELECT since, chapter FROM checkpoints WHERE fiction_id = ? AND chapter <= ? ORDER BY chapter",
        (fiction_id, row["current_chapter"]))]
    return {**dict(row), "checkpoints": checkpoints}


def create_fiction(conn, data):
    clean = _clean({"title": "", **data})
    chapter = whole_number(data.get("current_chapter", 0), "Chapter")
    fiction_id = conn.execute(
        f"INSERT INTO fictions ({', '.join(clean)}) VALUES ({', '.join('?' * len(clean))})",
        tuple(clean.values()),
    ).lastrowid
    if chapter:
        set_progress(conn, fiction_id, chapter)
    return fiction_id


def update_fiction(conn, fiction_id, data):
    get_fiction(conn, fiction_id)
    clean = _clean(data)
    if clean:
        conn.execute(f"UPDATE fictions SET {', '.join(f'{k} = ?' for k in clean)} WHERE id = ?",
                     (*clean.values(), fiction_id))


def set_fiction_deleted(conn, fiction_id, deleted):
    changed = conn.execute(
        "UPDATE fictions SET deleted_at = CASE WHEN ? THEN datetime('now') END WHERE id = ?",
        (deleted, fiction_id)).rowcount
    if not changed:
        raise NotFound("That fiction is not in your library.")


def set_progress(conn, fiction_id, chapter):
    """Record a reading session. Moving backwards is allowed, for corrections and re-reads."""
    chapter = whole_number(chapter, "Chapter")
    before = get_fiction(conn, fiction_id)["current_chapter"]
    conn.execute("UPDATE fictions SET current_chapter = ? WHERE id = ?", (chapter, fiction_id))
    conn.execute(
        "INSERT INTO reading_sessions (fiction_id, from_chapter, to_chapter) VALUES (?, ?, ?)",
        (fiction_id, before, chapter))
