# Working on this project

Every fiction is an independent world, and every chapter advances the reader's knowledge of it.

## Rules that must hold

1. **Read knowledge only through `gate.open_gate`** (normally via `knowledge.load`). Never read
   `entities`, `assertions`, `assertion_links`, `chapters` or `notes` with a normal connection in order
   to show them. Do not loosen the authorizer to make a query work; add a scoped view.
2. **Filter in the data layer.** The browser must never receive something it is expected to hide.
3. **Error messages, counts and warnings can spoil.** Do not mention records beyond the viewed chapter.
4. **Fictions never mix.** New tables that hold knowledge need `fiction_id`, composite foreign keys, a
   scoped view, and a place in the "every chapter of the demo" test.
5. **Nothing overwrites verified knowledge silently.** AI output becomes a reviewed proposal first, and is
   never marked verified automatically. Treat every extraction response as untrusted input.
6. **No automated Royal Road access.** See "Royal Road" in `docs/ARCHITECTURE.md`.
7. **Chapter text and notes never leave the computer automatically.**
8. **The browser shows only the answer to its latest request.** Load views and search through `guarded()`
   in `guard.js`; a late answer may belong to another chapter or world.

9. **Phone data stays on the phone** until the reader exports it. `phone/` makes no requests except for its own files.
10. **On the phone, only `codex.js` reads story records, discussions and suggestions.** Everyone else asks it for a view.
    Rules change together: `codex/knowledge.py` with `phone/knowledge.js`, `codex/review.py` and `codex/extraction/` with
    `phone/review.js` and `phone/extraction.js`.

## Layout

- `phone/`: the iPhone app, the main direction. Read `docs/PHONE.md` first. The rest is the desktop app.

- `codex/gate.py`: scoped reads. `codex/knowledge.py`: pure projection. `search.py` and `refresher.py`
  take a projection.
- `codex/views.py`: the part of a projection that one screen needs. Keep responses small.
- `codex/library.py`, `codex/authoring.py`: validated writes. The caller owns the transaction.
- `codex/maintenance.py`: merging duplicates and renumbering. Corrections, never story knowledge.
- `codex/intake/`: chapter importers. Adapters return `Draft`s and know nothing of the library.
- `codex/portable.py`: world files. A new table that holds knowledge belongs in its `TABLES`, and in `_redate`
  or a cascading foreign key for renumbering.
- `codex/extraction/`: request, format and extractors; cannot write. `codex/review.py`: checks proposals
  against the gated world. `codex/proposals.py`: queue, accept, reverse. See `docs/EXTRACTION.md`.
- `codex/backup.py`: backups, restore, and the copy made before a migration.
- `codex/web/api.py`: HTTP. `codex/web/static`: plain ES modules, no build step.
- `codex/sources/demo.py`, `salvage.py`: two unrelated synthetic stories. Keep fixtures original; never commit real chapter text.

## Commands

```powershell
uv run python -m unittest
uv run python -m codex --db data/dev.db
uv run python -m benchmarks
uv run python tools/make_demo.py     # after any change to codex/sources/demo.py
uv run python tools/stamp_phone.py   # after any change in phone/
```

## Conventions

- `known_from` is when the reader learns something, not when it happened.
- Change the schema by appending a script to `MIGRATIONS` in `codex/db.py`. Do not edit a released one.
- Build DOM with `h()` from `dom.js`; never use `innerHTML`.
- Flask is the only runtime dependency. Record the reason in `docs/DECISIONS.md` before adding another.
- A phone release raises `VERSION` in `phone/about.js` and adds to `CHANGELOG.md`.
- After changing a safeguard, break it on purpose and check that a test fails.

## Keeping GitHub current

The repository is <https://github.com/Eren-Enou/living-fiction-codex>. It is public.

- When a unit of work is finished and the tests pass, commit it to `main` with a descriptive message and
  push. Never force-push.
- Update the README and `docs/` in the same piece of work as the behavior they describe.
- Before pushing, check that nothing personal is included: databases, real chapter text, local paths, or
  email addresses. Commits use the GitHub no-reply address set in this repository's git config.
