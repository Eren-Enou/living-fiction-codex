# Architecture

> Every fiction is an independent world, and every chapter advances the reader's knowledge of that world.

## Shape

A single local Python process serves a JSON API and a static browser UI, backed by one SQLite file.

```
browser UI (codex/web/static)      presentation: renders only what the API returns
        │ JSON
HTTP API   (codex/web/api.py)      translation between HTTP and the modules below
        │
        ├── reads ──► gate.py ──► knowledge.py ──► views.py / search.py / refresher.py
        │             scoped SQL   pure projection   pure functions over a projection
        │
        ├── extraction/ ─► proposals.py ◄─ review.py    untrusted suggestions, checked and queued
        │                      │ accept
        ├── intake/ ─► authoring.py                chapters from files, previewed first
        └── writes ─► library.py, authoring.py, maintenance.py     validation and persistence
                              │
                       db.py + schema*.sql          connections, migrations, constraints
                              ▲
                       sources/                     adapters that feed knowledge in (demo today)
```

| Layer | Modules | May depend on |
|---|---|---|
| Presentation | `web/static` | the HTTP API only |
| Transport | `web/api.py` | everything below |
| Knowledge processing | `knowledge.py`, `views.py`, `search.py`, `refresher.py` | plain data; no SQL, no HTTP |
| Persistence | `db.py`, `gate.py`, `library.py`, `authoring.py`, `maintenance.py` | SQLite |
| Chapter import | `intake/` | `library.py`, `authoring.py` |
| World files | `portable.py` | SQLite, the gate, `extraction/format.py` |
| Extraction and review | `extraction/`, `review.py`, `proposals.py` | the gate, `knowledge.py`, `authoring.py` |
| Backups | `backup.py` | SQLite |
| Sources | `sources/*` | `library.py`, `authoring.py` |

## The spoiler gate

All knowledge is read through `gate.open_gate(db_path, fiction_id, chapter)`. It opens a read-only
connection, creates temporary views filtered to one fiction and one chapter, and then installs an
SQLite *authorizer* that refuses to compile any statement touching the underlying tables except
through those views.

A forgotten `WHERE known_from <= ?` is therefore an error, not a leak. The gate also refuses
chapters beyond the reader's recorded progress.

Everything downstream (entry pages, aliases, search, graph, timeline, refresher) is computed from
the gated rows. No component holds future data and hides it, including the browser: the API never
sends it.

Two things read outside the gate on purpose. A **complete world export** goes to a file marked as holding
spoilers, never to a page. **`library.get_fiction`** returns which chapters were recorded together, as numbers
only and up to the reader's progress.

### One request per screen

`GET /api/fictions/ID/world?chapter=N&view=NAME` returns a light overview (entries, chapter titles,
processing states) plus the records of one view: `refresher`, `entry`, `relationships`, `timeline`, `thoughts`,
`review` or `chapter`. [PERFORMANCE.md](PERFORMANCE.md) has the reasons and measurements.

### What the gate cannot do

- **Text typed under the wrong chapter.** If you write "secretly the queen" in a fact dated
  chapter 5, it will show at chapter 5. Dating is the author's responsibility.
- **Fiction-level fields.** Title, author, cover and URL are not chapter-dated.
- **Entry kind.** An entry's kind (character, location...) is fixed. If the kind itself is a twist,
  record two entries and connect them with an identity reveal.
- **The database file.** Opening it with another tool shows everything.

## Local server safety

The server binds to `127.0.0.1`, rejects unexpected `Host` headers (DNS rebinding), and accepts only
JSON bodies for writes (so another website cannot submit a form to it).

## Extraction pipeline

Chapter text or notes → request → extractor or outside assistant → parse → review → accept.
[EXTRACTION.md](EXTRACTION.md) describes the format and lifecycle. The structural points:

- **Requests come from the gate** at the chapter being processed, so later knowledge cannot influence them.
- **Extractors cannot write.** They return a document. `format.py` checks its shape; `review.py` checks it
  against the world at that chapter.
- **Proposals have their own tables**, with their own gated views. The projection does not read them.
- **Acceptance only adds**, through the same functions as manual entry, in one transaction. What was added
  is recorded, which is what makes reversal possible.

## Late answers in the browser

Moving the slider or switching worlds can leave an older request in flight. `guard.js` gives each view one
current request: starting a new one clears the old content, and any answer or error for an older request is
dropped. World, search and queue answers also carry their fiction and chapter.

## Migrations and backups

`PRAGMA user_version` numbers the schema. Before upgrading an existing file, `db.migrate` writes a
checked backup with SQLite's online backup API; if that fails, the upgrade does not start. Each migration
runs in one transaction. A file from a newer version of the app is refused.

## Royal Road

Automated retrieval is **not implemented**. Findings on 2026-12-27:

- The terms page (`royalroad.com/tos`) returned HTTP 403 to an automated read, and we did not try to
  get around it. **The terms are therefore unread**, and nothing here claims to know what they say.
- `robots.txt` was readable. It blocks AI training crawlers entirely and blocks AI assistants and AI
  search agents from chapter pages, with a comment that chapter text is to be read on Royal Road.
- We found no evidence of an official public API, but could not confirm there is none.

Until a person has read the current terms, or Royal Road grants permission, Royal Road is only a URL
you can store. Text gets in by hand.
