"""Bringing in many chapters at once.

An adapter turns a file into Drafts and knows nothing about the library. `prepare` checks them against
one fiction, and `run` saves them. Existing text, titles, links and notes are never overwritten, and
importing never changes reading progress. To add a source, write an adapter and list it in ADAPTERS.
"""

import hashlib
from dataclasses import dataclass, replace

from .. import authoring
from ..db import Invalid, NotFound
from ..library import get_fiction, web_link, whole_number
from . import epub, plain, rows, structured
from .draft import Draft

ADAPTERS = {"json": structured.read, "text": plain.read, "list": rows.read, "epub": epub.read}
MAX_CHAPTERS, MAX_CHARACTERS = 5000, 1_000_000
FIELDS = ("title", "body", "source_url")


@dataclass(frozen=True)
class Item:
    index: int
    draft: Draft
    adds: tuple      # Fields that are empty now and would be filled.
    keeps: tuple     # Fields that already hold something else, which stays.
    problems: tuple


def read(source, content, as_notes=False):
    """Run an adapter. With `as_notes`, text becomes a personal note instead of chapter text."""
    if source not in ADAPTERS:
        raise Invalid("Choose where the chapters come from.")
    if not isinstance(content, str) or not content.strip():
        raise Invalid("Choose a file or paste something to import.")
    drafts = ADAPTERS[source](content)
    if not drafts:
        raise Invalid("No chapters were found.")
    if len(drafts) > MAX_CHAPTERS:
        raise Invalid(f"There are {len(drafts)} chapters. Import at most {MAX_CHAPTERS} at once.")
    if as_notes:
        drafts = [replace(d, body="", note="\n\n".join(t for t in (d.note, d.body) if t)) for d in drafts]
    return drafts


def prepare(conn, fiction_id, drafts, numbers=None):
    """Match drafts to chapters. `numbers` maps an index to a chapter, or to None to leave it out."""
    get_fiction(conn, fiction_id)
    numbers = _numbers(numbers)
    chosen = [(i, replace(d, number=numbers.get(i, d.number))) for i, d in enumerate(drafts)
              if numbers.get(i, 0) is not None]
    count = {}
    for _, d in chosen:
        count[d.number] = count.get(d.number, 0) + 1
    items = []
    for i, d in chosen:
        problems = []
        if d.number is None:
            problems.append("Choose a chapter number, or leave it out.")
        elif isinstance(d.number, bool) or not isinstance(d.number, int) or not 0 <= d.number <= 1_000_000:
            problems.append("The chapter number must be a whole number, 0 or higher.")
        elif count[d.number] > 1:
            problems.append(f"Chapter {d.number} appears more than once.")
        if max(len(d.body), len(d.note), len(d.title)) > MAX_CHARACTERS:
            problems.append(f"Longer than {MAX_CHARACTERS:,} characters.")
        try:
            web_link(d.source_url)
        except Invalid as problem:
            problems.append(str(problem))
        adds, keeps = ((), ()) if problems else _compare(conn, fiction_id, d)
        items.append(Item(i, d, adds, keeps, tuple(problems)))
    return items


def preview(conn, fiction_id, drafts, numbers=None, reveal=False):
    """What `run` would do. Chapters past the reader's progress are described only by size."""
    progress = get_fiction(conn, fiction_id)["current_chapter"]
    described = []
    for item in prepare(conn, fiction_id, drafts, numbers):
        d = item.draft
        unread = d.number is None or not isinstance(d.number, int) or d.number > progress
        hidden = unread and not reveal
        described.append({
            "index": item.index, "number": d.number, "found": drafts[item.index].number,
            "title": None if hidden else d.title, "hidden": hidden, "unread": unread and d.number is not None,
            "words": len(d.body.split()), "note_words": len(d.note.split()), "link": bool(d.source_url),
            "adds": list(item.adds), "keeps": list(item.keeps), "problems": list(item.problems)})
    return {"fiction_id": fiction_id, "progress": progress, "items": described}


def run(conn, fiction_id, source, drafts, numbers=None):
    """Save everything that is new, or nothing if any chapter has a problem."""
    items = prepare(conn, fiction_id, drafts, numbers)
    errors = [f"{f'Chapter {i.draft.number}' if i.draft.number is not None else f'Section {i.index + 1}'}: {p}"
              for i in items for p in i.problems]
    if errors:
        raise Invalid("Nothing was imported.", errors[:50])
    changed = [i for i in items if i.adds]
    if not changed:
        return {"import_id": None, "chapters": 0, "unread": 0, "kept": sum(bool(i.keeps) for i in items)}
    progress = get_fiction(conn, fiction_id)["current_chapter"]
    import_id = conn.execute("INSERT INTO imports (fiction_id, source) VALUES (?, ?)",
                             (fiction_id, source)).lastrowid
    for item in changed:
        d, note_id = item.draft, None
        authoring.set_chapter(conn, fiction_id, d.number, {f: getattr(d, f) for f in item.adds if f != "note"})
        for field in item.adds:
            if field == "note":
                note_id = authoring.add_note(conn, fiction_id, {"chapter": d.number, "body": d.note})
            conn.execute(
                "INSERT INTO import_items (fiction_id, import_id, chapter, field, value_hash, note_id)"
                " VALUES (?, ?, ?, ?, ?, ?)",
                (fiction_id, import_id, d.number, field, _hash(getattr(d, field)),
                 note_id if field == "note" else None))
    return {"import_id": import_id, "chapters": len(changed),
            "unread": sum(i.draft.number > progress for i in changed), "kept": sum(bool(i.keeps) for i in items)}


def undo(conn, fiction_id, import_id):
    """Take back what an import filled in, except what has been changed since."""
    get_fiction(conn, fiction_id)
    if not conn.execute("SELECT 1 FROM imports WHERE fiction_id = ? AND id = ? AND undone_at IS NULL",
                        (fiction_id, import_id)).fetchone():
        raise NotFound("That import does not exist or was already undone.")
    items = conn.execute("SELECT * FROM import_items WHERE fiction_id = ? AND import_id = ?",
                         (fiction_id, import_id)).fetchall()
    conn.execute("DELETE FROM import_items WHERE import_id = ?", (import_id,))
    for r in items:
        if r["field"] == "note":
            row = conn.execute("SELECT body FROM notes WHERE id = ? AND chapter = ? AND entity_id IS NULL",
                               (r["note_id"], r["chapter"])).fetchone()
            if row and _hash(row["body"]) == r["value_hash"]:
                conn.execute("DELETE FROM notes WHERE id = ?", (r["note_id"],))
        else:
            row = conn.execute(f"SELECT {r['field']} FROM chapters WHERE fiction_id = ? AND number = ?",
                               (fiction_id, r["chapter"])).fetchone()
            if _hash(row[0]) == r["value_hash"]:
                conn.execute(f"UPDATE chapters SET {r['field']} = '' WHERE fiction_id = ? AND number = ?",
                             (fiction_id, r["chapter"]))
    for number in {r["chapter"] for r in items}:
        conn.execute(
            """DELETE FROM chapters WHERE fiction_id = :f AND number = :n
               AND title = '' AND body = '' AND source_url = '' AND processed_at IS NULL
               AND NOT EXISTS (SELECT 1 FROM entities WHERE fiction_id = :f AND introduced_in = :n)
               AND NOT EXISTS (SELECT 1 FROM assertions WHERE fiction_id = :f AND known_from = :n)
               AND NOT EXISTS (SELECT 1 FROM notes WHERE fiction_id = :f AND chapter = :n)
               AND NOT EXISTS (SELECT 1 FROM batches WHERE fiction_id = :f AND chapter = :n)
               AND NOT EXISTS (SELECT 1 FROM checkpoints WHERE fiction_id = :f AND chapter = :n)
               AND NOT EXISTS (SELECT 1 FROM import_items WHERE fiction_id = :f AND chapter = :n)""",
            {"f": fiction_id, "n": number})
    conn.execute("UPDATE imports SET undone_at = datetime('now') WHERE id = ?", (import_id,))


def history(conn, fiction_id):
    """Imports that can still be undone, newest first."""
    get_fiction(conn, fiction_id)
    return [dict(r) for r in conn.execute(
        """SELECT i.id, i.source, i.created_at, count(DISTINCT t.chapter) AS chapters
           FROM imports i JOIN import_items t ON t.import_id = i.id
           WHERE i.fiction_id = ? AND i.undone_at IS NULL GROUP BY i.id ORDER BY i.id DESC""", (fiction_id,))]


def _compare(conn, fiction_id, d):
    row = conn.execute("SELECT title, body, source_url FROM chapters WHERE fiction_id = ? AND number = ?",
                       (fiction_id, d.number)).fetchone()
    adds, keeps = [], []
    for field in FIELDS:
        new, old = getattr(d, field), row[field] if row else ""
        if new and not old:
            adds.append(field)
        elif new and new != old:
            keeps.append(field)
    if d.note and not conn.execute(
            "SELECT 1 FROM notes WHERE fiction_id = ? AND chapter = ? AND body = ? AND deleted_at IS NULL",
            (fiction_id, d.number, d.note)).fetchone():
        adds.append("note")
    return tuple(adds), tuple(keeps)


def _numbers(numbers):
    if numbers is None:
        return {}
    if not isinstance(numbers, dict) or not all(str(k).isascii() and str(k).isdigit() for k in numbers):
        raise Invalid("The chapter mapping must be an object from position to chapter number.")
    for n in numbers.values():
        if n is not None:
            whole_number(n, "Chapter")
    return {int(k): n for k, n in numbers.items()}


def _hash(value):
    return hashlib.sha256(value.encode()).hexdigest()
