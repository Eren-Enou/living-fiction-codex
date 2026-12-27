"""Correcting the records themselves: duplicate entries and chapter numbers.

None of this is story knowledge. A reveal that two people are one is an identity assertion, dated to a
chapter; merging a duplicate says the reader wrote one person down twice, and applies at every chapter.
Callers own the transaction.
"""

import json
from difflib import SequenceMatcher

from .authoring import _live, ensure_chapter
from .db import Invalid, NotFound
from .library import get_fiction, text, whole_number
from .search import fold


# Duplicate entries

def merge(conn, fiction_id, kept_id, duplicate_id):
    """Show the duplicate as part of the kept entry. No record is changed, so `separate` undoes it."""
    kept = _live(conn, "entities", fiction_id, kept_id)
    duplicate = _live(conn, "entities", fiction_id, duplicate_id)
    if kept["id"] == duplicate["id"]:
        raise Invalid("Choose two different entries.")
    if kept["same_as"] or duplicate["same_as"]:
        raise Invalid("One of these is already merged into another entry.")
    if conn.execute("SELECT 1 FROM entities WHERE same_as = ? AND deleted_at IS NULL", (duplicate["id"],)).fetchone():
        raise Invalid("The entry you want to merge has duplicates of its own. Merge the other way round, "
                      "or separate those first.")
    progress = get_fiction(conn, fiction_id)["current_chapter"]
    if conn.execute(
            """SELECT 1 FROM assertions WHERE kind = 'identity' AND deleted_at IS NULL AND known_from <= ?
               AND ((subject_id = ? AND object_id = ?) OR (object_id = ? AND subject_id = ?))""",
            (progress, kept["id"], duplicate["id"], kept["id"], duplicate["id"])).fetchone():
        raise Invalid("The story itself reveals that these two are the same. Merging them as a duplicate "
                      "would show that from the start. If the reveal was recorded by mistake, delete it first.")
    conn.execute("UPDATE entities SET same_as = ? WHERE id = ?", (kept["id"], duplicate["id"]))


def separate(conn, fiction_id, duplicate_id):
    duplicate = _live(conn, "entities", fiction_id, duplicate_id)
    if not duplicate["same_as"]:
        raise NotFound("That entry is not merged into another.")
    conn.execute("UPDATE entities SET same_as = NULL WHERE id = ?", (duplicate["id"],))


def suspects(world, limit=30):
    """Pairs of entries of one kind whose names suggest they are the same thing, likeliest first."""
    names, written = {}, {}
    for e in world["entries"]:
        for name in (e["name"], *e["aliases"]):
            names.setdefault((e["kind"], fold(name)), set()).add(e["id"])
            written.setdefault(fold(name), name)
    found = {}

    def pair(a, b, score, reason):
        key = (min(a, b), max(a, b))
        if a != b and score > found.get(key, (0,))[0]:
            found[key] = (score, reason)

    by_word, by_start = {}, {}
    for (kind, name), ids in names.items():
        for a in ids:
            for b in ids:
                pair(a, b, 3, f"Both are called {written[name]}.")
        words = [w for w in name.split() if w not in ("the", "a", "an", "of", "and")]
        if words:
            by_start.setdefault((kind, name[:2]), []).append((name, ids))
            for w in set(words):
                by_word.setdefault((kind, w), []).append((set(words), ids))
    for group in by_word.values():
        if len(group) > 12:
            continue  # A shared surname or title says little.
        for i, (words, ids) in enumerate(group):
            for other, others in group[i + 1:]:
                if words <= other or other <= words:
                    for a in ids:
                        for b in others:
                            pair(a, b, 2, "One name contains the other.")
    for group in by_start.values():
        for i, (name, ids) in enumerate(group[:80]):
            for other, others in group[i + 1:80]:
                if abs(len(name) - len(other)) < 3 and len(name) > 4 and not name[-1].isdigit() \
                        and SequenceMatcher(None, name, other).ratio() >= 0.9:
                    for a in ids:
                        for b in others:
                            pair(a, b, 1, "The names are spelled alike.")
    return [{"a": a, "b": b, "reason": reason} for (a, b), (_, reason) in
            sorted(found.items(), key=lambda x: (-x[1][0], x[0]))[:limit]]


# Chapter numbers

_AWAY = 10_000_000  # Numbers are moved out of range first, so that none collide on the way.


def insert_chapters(conn, fiction_id, at, count=1, title=""):
    """Make room for chapters the author added. Later chapters, and everything dated to them, move up."""
    at, count = _place(conn, fiction_id, at), whole_number(count, "Number of chapters")
    if not 1 <= count <= 1000:
        raise Invalid("Insert between 1 and 1000 chapters.")
    _shift(conn, fiction_id, at, count)
    for n in range(at, at + count):
        ensure_chapter(conn, fiction_id, n)
    conn.execute("UPDATE chapters SET title = ? WHERE fiction_id = ? AND number = ?",
                 (text(title, "Title"), fiction_id, at))


def remove_chapter(conn, fiction_id, at):
    """Close the gap left by a chapter the author removed or joined to the one before it.

    What was recorded in it moves to the previous chapter. Later chapters move down.
    """
    at = _place(conn, fiction_id, at)
    if at > get_fiction(conn, fiction_id)["current_chapter"]:
        raise Invalid("Choose a chapter you have finished.")
    ensure_chapter(conn, fiction_id, at)
    before = ensure_chapter(conn, fiction_id, at - 1)
    key = {"f": fiction_id, "at": at, "to": before}
    if conn.execute("SELECT count(*) FROM checkpoints WHERE fiction_id = :f AND chapter IN (:at, :to)", key).fetchone()[0] > 1:
        raise Invalid("Both chapters have a checkpoint. Remove one of them first.")
    if conn.execute("""SELECT 1 FROM batches a JOIN batches b USING (fiction_id, fingerprint)
                       WHERE a.fiction_id = :f AND a.chapter = :at AND b.chapter = :to""", key).fetchone():
        raise Invalid("Both chapters have the same imported proposals, so they cannot be joined.")
    conn.execute("UPDATE checkpoints SET since = min(since, :to), chapter = :to WHERE fiction_id = :f AND chapter = :at", key)
    for table, column in (("entities", "introduced_in"), ("assertions", "known_from"), ("notes", "chapter"),
                          ("batches", "chapter")):
        conn.execute(f"UPDATE {table} SET {column} = :to WHERE fiction_id = :f AND {column} = :at", key)
    _redate(conn, fiction_id, lambda n: before if n == at else n)
    conn.execute(
        """UPDATE chapters AS p SET
               title = CASE WHEN p.title = '' THEN g.title ELSE p.title END,
               source_url = CASE WHEN p.source_url = '' THEN g.source_url ELSE p.source_url END,
               body = CASE WHEN p.body = '' OR g.body = '' THEN p.body || g.body
                           ELSE p.body || char(10, 10) || g.body END,
               processed_at = CASE WHEN g.body = '' OR g.processed_at IS NOT NULL THEN p.processed_at END
           FROM chapters g WHERE p.fiction_id = :f AND p.number = :to AND g.fiction_id = :f AND g.number = :at""", key)
    conn.execute("DELETE FROM import_items WHERE fiction_id = :f AND chapter = :at", key)
    conn.execute("DELETE FROM chapters WHERE fiction_id = :f AND number = :at", key)
    _shift(conn, fiction_id, at, -1)


def _place(conn, fiction_id, at):
    progress = get_fiction(conn, fiction_id)["current_chapter"]
    if not 1 <= whole_number(at, "Chapter") <= progress + 1:
        raise Invalid(f"Choose a chapter from 1 to {progress + 1}.")
    return at


def _shift(conn, fiction_id, at, by):
    key = {"f": fiction_id, "at": at, "by": by, "away": _AWAY}
    # Foreign keys carry entries, records, notes, batches and imports along.
    conn.execute("UPDATE chapters SET number = number + :away WHERE fiction_id = :f AND number >= :at", key)
    # When a chapter is removed, the one after it takes its number, so a range starting there still does.
    conn.execute("UPDATE checkpoints SET since = since + :by WHERE fiction_id = :f AND since >= :at + (:by < 0)", key)
    conn.execute("UPDATE chapters SET number = number - :away + :by WHERE fiction_id = :f AND number >= :away", key)
    _redate(conn, fiction_id, lambda n: n + by if n >= at else n)
    # Finished chapters stay finished, though their numbers change.
    conn.execute("UPDATE fictions SET current_chapter = current_chapter + :by WHERE id = :f AND current_chapter >= :at", key)
    for column in ("from_chapter", "to_chapter"):
        conn.execute(f"UPDATE reading_sessions SET {column} = {column} + :by WHERE fiction_id = :f AND {column} >= :at", key)


def _redate(conn, fiction_id, move):
    """Chapter numbers kept inside JSON, which foreign keys cannot follow."""
    for row in conn.execute("SELECT id, data FROM proposals WHERE fiction_id = ?", (fiction_id,)).fetchall():
        data = json.loads(row["data"])
        if move(data["known_from"]) != data["known_from"]:
            data["known_from"] = move(data["known_from"])
            conn.execute("UPDATE proposals SET data = ? WHERE id = ?", (json.dumps(data, ensure_ascii=False), row["id"]))
    for row in conn.execute("SELECT id, snapshot FROM proposal_results WHERE fiction_id = ? AND snapshot <> ''",
                            (fiction_id,)).fetchall():
        snapshot = json.loads(row["snapshot"])  # See proposals._snapshot for the order.
        if move(snapshot[4]) != snapshot[4]:
            snapshot[4] = move(snapshot[4])
            conn.execute("UPDATE proposal_results SET snapshot = ? WHERE id = ?",
                         (json.dumps(snapshot, ensure_ascii=False), row["id"]))
