"""The spoiler gate: the only way knowledge leaves the database.

A Gate is a read-only connection scoped to one fiction and one chapter. Temporary views apply the
visibility rule, and an SQLite authorizer rejects any statement that reads the underlying tables by
another route. A query that forgets the rule fails instead of leaking.
"""

import sqlite3
from contextlib import contextmanager
from pathlib import Path

from .db import Invalid, NotFound

# An entry may include duplicates recorded by mistake (entities.same_as). It is met when the first of
# them is, and every record is shown as being about the entry that was kept.
VIEWS = {
    "visible_chapters": """
        SELECT c.number, c.title, c.body, c.source_url, c.processed_at, c.processing_error
        FROM main.chapters c JOIN temp.scope s
          ON c.fiction_id = s.fiction_id AND c.number <= s.chapter""",
    "visible_entities": """
        SELECT e.id, e.kind, coalesce(
                   (SELECT min(d.introduced_in, e.introduced_in) FROM main.entities d
                    WHERE d.same_as = e.id AND d.deleted_at IS NULL
                    ORDER BY d.introduced_in LIMIT 1), e.introduced_in) AS introduced_in
        FROM main.entities e JOIN temp.scope s ON e.fiction_id = s.fiction_id
        WHERE e.same_as IS NULL AND e.deleted_at IS NULL
          AND (e.introduced_in <= s.chapter OR EXISTS (
               SELECT 1 FROM main.entities d WHERE d.same_as = e.id AND d.deleted_at IS NULL
                 AND d.introduced_in <= s.chapter))""",
    "visible_duplicates": """
        SELECT d.id, d.same_as AS entry_id, d.introduced_in
        FROM main.entities d JOIN temp.scope s
          ON d.fiction_id = s.fiction_id AND d.introduced_in <= s.chapter
        WHERE d.deleted_at IS NULL AND d.same_as IN (SELECT id FROM temp.visible_entities)""",
    "visible_assertions": """
        SELECT a.id, a.kind, coalesce(x.same_as, x.id) AS subject_id,
               CASE WHEN a.kind = 'name' AND x.same_as IS NOT NULL THEN 'alias' ELSE a.predicate END
                   AS predicate,
               a.value, coalesce(y.same_as, y.id) AS object_id, a.known_from,
               a.basis, a.status, a.origin, a.source_note,
               x.same_as IS NOT NULL AS from_duplicate
        FROM main.assertions a JOIN temp.scope s
          ON a.fiction_id = s.fiction_id AND a.known_from <= s.chapter
        JOIN main.entities x ON x.id = a.subject_id AND x.deleted_at IS NULL
        LEFT JOIN main.entities y ON y.id = a.object_id AND y.deleted_at IS NULL
        WHERE a.deleted_at IS NULL
          AND +coalesce(x.same_as, x.id) IN (SELECT id FROM temp.visible_entities)
          AND (a.object_id IS NULL
               OR +coalesce(y.same_as, y.id) IN (SELECT id FROM temp.visible_entities))""",
    # The unary + keeps SQLite from running the inner view once per link: 20 ms instead of 10 s.
    "visible_links": """
        SELECT l.source_id, l.target_id, l.mode
        FROM main.assertion_links l JOIN temp.scope s ON l.fiction_id = s.fiction_id
        WHERE +l.source_id IN (SELECT id FROM temp.visible_assertions)
          AND +l.target_id IN (SELECT id FROM temp.visible_assertions)""",
    "visible_checkpoints": """
        SELECT c.chapter, c.since, c.recap
        FROM main.checkpoints c JOIN temp.scope s
          ON c.fiction_id = s.fiction_id AND c.chapter <= s.chapter""",
    "visible_notes": """
        SELECT n.id, coalesce(e.same_as, e.id) AS entity_id, n.chapter, n.body, n.created_at
        FROM main.notes n JOIN temp.scope s
          ON n.fiction_id = s.fiction_id AND n.chapter <= s.chapter
        LEFT JOIN main.entities e ON e.id = n.entity_id AND e.deleted_at IS NULL
        WHERE n.deleted_at IS NULL
          AND (n.entity_id IS NULL
               OR +coalesce(e.same_as, e.id) IN (SELECT id FROM temp.visible_entities))""",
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
