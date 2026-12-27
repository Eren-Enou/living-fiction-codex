-- Chapter records and the extraction review queue. See docs/DATA_MODEL.md.

ALTER TABLE chapters ADD COLUMN source_url TEXT NOT NULL DEFAULT '';
-- Set when the reader says a chapter's knowledge is complete. Reading progress is separate.
ALTER TABLE chapters ADD COLUMN processed_at TEXT;

CREATE TABLE batches (
    id             INTEGER PRIMARY KEY,
    fiction_id     INTEGER NOT NULL REFERENCES fictions (id) ON DELETE CASCADE,
    chapter        INTEGER NOT NULL,
    extractor      TEXT NOT NULL,
    origin         TEXT NOT NULL CHECK (origin IN ('ai', 'import')),
    format_version INTEGER NOT NULL,
    -- Hash of the normalized proposals: importing the same response again finds this batch.
    fingerprint    TEXT NOT NULL,
    created_at     TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
    UNIQUE (fiction_id, id),
    UNIQUE (fiction_id, chapter, fingerprint),
    FOREIGN KEY (fiction_id, chapter) REFERENCES chapters (fiction_id, number) ON UPDATE CASCADE
);

-- Candidates only. Nothing here is knowledge until it is accepted into entities and assertions.
CREATE TABLE proposals (
    id         INTEGER PRIMARY KEY,
    fiction_id INTEGER NOT NULL,
    batch_id   INTEGER NOT NULL,
    key        TEXT NOT NULL,
    kind       TEXT NOT NULL CHECK (kind IN ('entity', 'name', 'fact', 'relationship', 'identity')),
    data       TEXT NOT NULL CHECK (json_valid(data)),
    state      TEXT NOT NULL DEFAULT 'pending'
               CHECK (state IN ('pending', 'accepted', 'rejected', 'reversed')),
    decided_at TEXT,
    UNIQUE (fiction_id, id),
    UNIQUE (batch_id, key),
    FOREIGN KEY (fiction_id, batch_id) REFERENCES batches (fiction_id, id) ON DELETE CASCADE
);

-- What accepting a proposal created, so that it can be reversed.
CREATE TABLE proposal_results (
    id           INTEGER PRIMARY KEY,
    fiction_id   INTEGER NOT NULL,
    proposal_id  INTEGER NOT NULL,
    entity_id    INTEGER,
    assertion_id INTEGER,
    -- The assertion as accepted. If it differs now, the reader has edited it and it is kept.
    snapshot     TEXT NOT NULL DEFAULT '',
    CHECK ((entity_id IS NULL) <> (assertion_id IS NULL)),
    FOREIGN KEY (fiction_id, proposal_id) REFERENCES proposals (fiction_id, id) ON DELETE CASCADE,
    FOREIGN KEY (fiction_id, entity_id) REFERENCES entities (fiction_id, id),
    FOREIGN KEY (fiction_id, assertion_id) REFERENCES assertions (fiction_id, id)
);
CREATE INDEX results_by_proposal ON proposal_results (proposal_id);
