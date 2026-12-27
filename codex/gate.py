"""The spoiler gate: the only way knowledge leaves the database.

A Gate is a read-only connection scoped to one fiction and one chapter. Temporary views apply the
visibility rule, and an SQLite authorizer rejects any statement that reads the underlying tables by
another route. A query that forgets the rule fails instead of leaking.
"""

import sqlite3
from contextlib import contextmanager
from pathlib import Path

from .db import Invalid, NotFound

VIEWS = {
    "visible_chapters": """
        SELECT c.number, c.title, c.body, c.source_url, c.processed_at
        FROM main.chapters c JOIN temp.scope s
          ON c.fiction_id = s.fiction_id AND c.number <= s.chapter""",
    "visible_entities": """
        SELECT e.id, e.kind, e.introduced_in
        FROM main.entities e JOIN temp.scope s
          ON e.fiction_id = s.fiction_id AND e.introduced_in <= s.chapter
        WHERE e.deleted_at IS NULL""",
    "visible_assertions": """
        SELECT a.id, a.kind, a.subject_id, a.predicate, a.value, a.object_id, a.known_from,
               a.basis, a.status, a.origin, a.source_note
        FROM main.assertions a JOIN temp.scope s
          ON a.fiction_id = s.fiction_id AND a.known_from <= s.chapter
        WHERE a.deleted_at IS NULL
          AND a.subject_id IN (SELECT id FROM temp.visible_entities)
          AND (a.object_id IS NULL OR a.object_id IN (SELECT id FROM temp.visible_entities))""",
    "visible_links": """
        SELECT l.source_id, l.target_id, l.mode
        FROM main.assertion_links l
        WHERE l.source_id IN (SELECT id FROM temp.visible_assertions)
          AND l.target_id IN (SELECT id FROM temp.visible_assertions)""",
    "visible_notes": """
        SELECT n.id, n.entity_id, n.chapter, n.body, n.created_at
        FROM main.notes n JOIN temp.scope s
          ON n.fiction_id = s.fiction_id AND n.chapter <= s.chapter
        WHERE n.deleted_at IS NULL
          AND (n.entity_id IS NULL OR n.entity_id IN (SELECT id FROM temp.visible_entities))""",
    # The review queue. Candidates only: knowledge.py must never read these.
    "visible_batches": """
        SELECT b.id, b.chapter, b.extractor, b.origin, b.fingerprint, b.created_at
        FROM main.batches b JOIN temp.scope s
          ON b.fiction_id = s.fiction_id AND b.chapter <= s.chapter""",
    "visible_proposals": """
        SELECT p.id, p.batch_id, p.key, p.kind, p.data, p.state
        FROM main.proposals p
        WHERE p.batch_id IN (SELECT id FROM temp.visible_batches)""",
    "visible_results": """
        SELECT r.id, r.proposal_id, r.entity_id, r.assertion_id
        FROM main.proposal_results r
        WHERE r.proposal_id IN (SELECT id FROM temp.visible_proposals)""",
}


def _authorize(action, table, _column, _database, source):
    if action in (sqlite3.SQLITE_SELECT, sqlite3.SQLITE_FUNCTION, sqlite3.SQLITE_RECURSIVE):
        return sqlite3.SQLITE_OK
    if action == sqlite3.SQLITE_READ and (table in VIEWS or source in VIEWS):
        return sqlite3.SQLITE_OK
    return sqlite3.SQLITE_DENY


@contextmanager
def open_gate(path, fiction_id, chapter=None):
    """Yield (connection, chapter). `chapter` defaults to the reader's current progress."""
    conn = sqlite3.connect(f"{Path(path).resolve().as_uri()}?mode=ro", uri=True)
    try:
        conn.row_factory = sqlite3.Row
        row = conn.execute(
            "SELECT current_chapter FROM fictions WHERE id = ? AND deleted_at IS NULL",
            (fiction_id,),
        ).fetchone()
        if row is None:
            raise NotFound("That fiction is not in your library.")
        progress = row["current_chapter"]
        chapter = progress if chapter is None else chapter
        if not 0 <= chapter <= progress:
            raise Invalid(f"You have read to chapter {progress}. Update your progress to go further.")

        conn.execute("CREATE TEMP TABLE scope (fiction_id INTEGER, chapter INTEGER)")
        conn.execute("INSERT INTO temp.scope VALUES (?, ?)", (fiction_id, chapter))
        for name, query in VIEWS.items():
            conn.execute(f"CREATE TEMP VIEW {name} AS {query}")
        conn.commit()
        conn.set_authorizer(_authorize)
        yield conn, chapter
    finally:
        conn.close()
