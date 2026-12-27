# Architecture

> Every fiction is an independent world, and every chapter advances the reader's knowledge of that world.

## Shape

A single local Python process serves a JSON API and a static browser UI, backed by one SQLite file.

```
browser UI (codex/web/static)      presentation: renders only what the API returns
        │ JSON
HTTP API   (codex/web/api.py)      translation between HTTP and the modules below
        │
        ├── reads ──► gate.py ──► knowledge.py ──► search.py / refresher.py
        │             scoped SQL   pure projection   pure functions over a projection
        │
        └── writes ─► library.py, authoring.py     validation and persistence
                              │
                       db.py + schema.sql           connections, migrations, constraints
                              ▲
                       sources/                     adapters that feed knowledge in (demo today)
```

| Layer | Modules | May depend on |
|---|---|---|
| Presentation | `web/static` | the HTTP API only |
| Transport | `web/api.py` | everything below |
| Knowledge processing | `knowledge.py`, `search.py`, `refresher.py` | plain data; no SQL, no HTTP |
| Persistence | `db.py`, `gate.py`, `library.py`, `authoring.py` | SQLite |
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

## Future ingestion pipeline (designed, not built)

Chapter text → entities → aliases → facts → relationships → events → reconciliation → **human
review** → persistence.

- **Sources** yield `(chapter number, title, text)`. Manual paste and EPUB come first.
- **Extractors** take one chapter plus the gated projection *at that chapter* and return candidate
  records. A provider (local model, hosted API, or rules) is one implementation of that function.
  Feeding it the gated projection stops later knowledge contaminating earlier extraction.
- **Proposals** are stored in their own table, never in `assertions`. A proposal names what it would
  add and which existing assertion it would supersede or conflict with.
- **Review** accepts, edits or rejects. Acceptance only *adds* assertions with `origin = 'ai'`. It
  never edits a row, so undoing it is a deletion, and the previous assertion becomes current again.

No interface code exists for this yet; it should be shaped by the first real source.

## Royal Road

Automated retrieval is **not implemented**. Findings on 2026-12-27:

- The terms page (`royalroad.com/tos`) returned HTTP 403 to an automated read, and we did not try to
  get around it. **The terms are therefore unread**, and nothing here claims to know what they say.
- `robots.txt` was readable. It blocks AI training crawlers entirely and blocks AI assistants and AI
  search agents from chapter pages, with a comment that chapter text is to be read on Royal Road.
- We found no evidence of an official public API, but could not confirm there is none.

Until a person has read the current terms, or Royal Road grants permission, Royal Road is only a URL
you can store. Text gets in by hand.
