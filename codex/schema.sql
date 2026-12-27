-- See docs/DATA_MODEL.md for the reasoning behind this schema.

CREATE TABLE fictions (
    id              INTEGER PRIMARY KEY,
    title           TEXT NOT NULL CHECK (title <> ''),
    author          TEXT NOT NULL DEFAULT '',
    cover_url       TEXT NOT NULL DEFAULT '',
    source_url      TEXT NOT NULL DEFAULT '',
    status          TEXT NOT NULL DEFAULT 'planned'
                    CHECK (status IN ('reading', 'paused', 'completed', 'dropped', 'planned')),
    current_chapter INTEGER NOT NULL DEFAULT 0 CHECK (current_chapter >= 0),
    created_at      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
    deleted_at      TEXT
);

CREATE TABLE reading_sessions (
    id           INTEGER PRIMARY KEY,
    fiction_id   INTEGER NOT NULL REFERENCES fictions (id) ON DELETE CASCADE,
    from_chapter INTEGER NOT NULL,
    to_chapter   INTEGER NOT NULL,
    read_at      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);
CREATE INDEX reading_sessions_by_fiction ON reading_sessions (fiction_id, read_at);

-- Chapter 0 is what the reader knows before starting.
CREATE TABLE chapters (
    fiction_id INTEGER NOT NULL REFERENCES fictions (id) ON DELETE CASCADE,
    number     INTEGER NOT NULL CHECK (number >= 0),
    title      TEXT NOT NULL DEFAULT '',
    body       TEXT NOT NULL DEFAULT '',
    PRIMARY KEY (fiction_id, number)
) WITHOUT ROWID;

CREATE TABLE entities (
    id            INTEGER PRIMARY KEY,
    fiction_id    INTEGER NOT NULL REFERENCES fictions (id) ON DELETE CASCADE,
    kind          TEXT NOT NULL CHECK (kind IN ('character', 'faction', 'location', 'species',
                                                'power', 'item', 'event', 'term', 'mystery')),
    introduced_in INTEGER NOT NULL,
    deleted_at    TEXT,
    UNIQUE (fiction_id, id),
    FOREIGN KEY (fiction_id, introduced_in) REFERENCES chapters (fiction_id, number)
        ON UPDATE CASCADE
);

CREATE TABLE assertions (
    id          INTEGER PRIMARY KEY,
    fiction_id  INTEGER NOT NULL REFERENCES fictions (id) ON DELETE CASCADE,
    kind        TEXT NOT NULL CHECK (kind IN ('name', 'fact', 'relationship', 'identity')),
    subject_id  INTEGER NOT NULL,
    predicate   TEXT NOT NULL DEFAULT '',
    value       TEXT NOT NULL DEFAULT '',
    object_id   INTEGER,
    known_from  INTEGER NOT NULL,
    basis       TEXT NOT NULL DEFAULT 'narrative'
                CHECK (basis IN ('narrative', 'interpretation', 'theory')),
    status      TEXT NOT NULL DEFAULT 'unverified' CHECK (status IN ('unverified', 'verified')),
    origin      TEXT NOT NULL DEFAULT 'reader' CHECK (origin IN ('reader', 'ai', 'import')),
    source_note TEXT NOT NULL DEFAULT '',
    created_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
    deleted_at  TEXT,
    UNIQUE (fiction_id, id),
    -- Composite keys make a reference into another fiction impossible.
    FOREIGN KEY (fiction_id, subject_id) REFERENCES entities (fiction_id, id),
    FOREIGN KEY (fiction_id, object_id) REFERENCES entities (fiction_id, id),
    FOREIGN KEY (fiction_id, known_from) REFERENCES chapters (fiction_id, number)
        ON UPDATE CASCADE,
    CHECK (status = 'unverified' OR basis = 'narrative'),
    CHECK ((kind IN ('relationship', 'identity')) = (object_id IS NOT NULL)),
    CHECK (object_id IS NULL OR object_id <> subject_id),
    CHECK (kind NOT IN ('name', 'fact') OR value <> ''),
    CHECK (kind <> 'name' OR (predicate IN ('primary', 'alias') AND basis = 'narrative')),
    CHECK (kind NOT IN ('fact', 'relationship') OR predicate <> '')
);
CREATE INDEX assertions_by_chapter ON assertions (fiction_id, known_from);

-- source_id is the newer assertion: it supersedes, or conflicts with, target_id.
CREATE TABLE assertion_links (
    fiction_id INTEGER NOT NULL,
    source_id  INTEGER NOT NULL,
    target_id  INTEGER NOT NULL,
    mode       TEXT NOT NULL CHECK (mode IN ('changed', 'corrected', 'conflicts')),
    PRIMARY KEY (source_id, target_id),
    CHECK (source_id <> target_id),
    FOREIGN KEY (fiction_id, source_id) REFERENCES assertions (fiction_id, id) ON DELETE CASCADE,
    FOREIGN KEY (fiction_id, target_id) REFERENCES assertions (fiction_id, id) ON DELETE CASCADE
) WITHOUT ROWID;

CREATE TABLE notes (
    id         INTEGER PRIMARY KEY,
    fiction_id INTEGER NOT NULL REFERENCES fictions (id) ON DELETE CASCADE,
    entity_id  INTEGER,
    chapter    INTEGER NOT NULL,
    body       TEXT NOT NULL CHECK (body <> ''),
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
    deleted_at TEXT,
    FOREIGN KEY (fiction_id, entity_id) REFERENCES entities (fiction_id, id),
    FOREIGN KEY (fiction_id, chapter) REFERENCES chapters (fiction_id, number) ON UPDATE CASCADE
);
CREATE INDEX notes_by_chapter ON notes (fiction_id, chapter);
