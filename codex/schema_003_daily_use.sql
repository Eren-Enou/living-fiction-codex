-- Checkpoints, bulk imports, duplicate entries and processing errors. See docs/DATA_MODEL.md.

-- What the reader knew by a chapter, recorded in one go. Nothing says when, between `since` and
-- `chapter`, each part of it was learned.
CREATE TABLE checkpoints (
    fiction_id INTEGER NOT NULL REFERENCES fictions (id) ON DELETE CASCADE,
    chapter    INTEGER NOT NULL,
    since      INTEGER NOT NULL DEFAULT 1 CHECK (since >= 0),
    recap      TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
    PRIMARY KEY (fiction_id, chapter),
    CHECK (since <= chapter),
    FOREIGN KEY (fiction_id, chapter) REFERENCES chapters (fiction_id, number) ON UPDATE CASCADE
) WITHOUT ROWID;

-- One bulk intake of chapters, with what it filled in, so that it can be undone.
CREATE TABLE imports (
    id         INTEGER PRIMARY KEY,
    fiction_id INTEGER NOT NULL REFERENCES fictions (id) ON DELETE CASCADE,
    source     TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
    undone_at  TEXT,
    UNIQUE (fiction_id, id)
);
CREATE TABLE import_items (
    fiction_id INTEGER NOT NULL,
    import_id  INTEGER NOT NULL,
    chapter    INTEGER NOT NULL,
    field      TEXT NOT NULL CHECK (field IN ('title', 'body', 'source_url', 'note')),
    value_hash TEXT NOT NULL,
    note_id    INTEGER,
    PRIMARY KEY (import_id, chapter, field),
    CHECK ((field = 'note') = (note_id IS NOT NULL)),
    FOREIGN KEY (fiction_id, import_id) REFERENCES imports (fiction_id, id) ON DELETE CASCADE,
    FOREIGN KEY (fiction_id, chapter) REFERENCES chapters (fiction_id, number) ON UPDATE CASCADE
) WITHOUT ROWID;

-- Set on an entry recorded twice by mistake: it is shown as part of the other one at every chapter.
-- This corrects the records. A reveal inside the story is an identity assertion instead.
ALTER TABLE entities ADD COLUMN same_as INTEGER REFERENCES entities (id);
CREATE INDEX entities_by_same_as ON entities (same_as) WHERE same_as IS NOT NULL;

-- Why the last extraction of a chapter failed, until one succeeds.
ALTER TABLE chapters ADD COLUMN processing_error TEXT NOT NULL DEFAULT '';

CREATE INDEX assertions_by_subject ON assertions (subject_id);
CREATE INDEX assertions_by_object ON assertions (object_id) WHERE object_id IS NOT NULL;
CREATE INDEX links_by_target ON assertion_links (target_id);
CREATE INDEX notes_by_entity ON notes (entity_id) WHERE entity_id IS NOT NULL;
