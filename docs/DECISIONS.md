# Decisions

## 1. Rattle is not used (2026-12-27)

Evaluated [anthropics/rattle](https://github.com/anthropics/rattle) at commit `3237c14` by reading its
documentation; it was not built or run. Other, unrelated projects share the name.

Rattle is a Rust-like language with machine-checked contracts, aimed at verified systems code.

| Need | Rattle |
|---|---|
| Runs on this Windows machine | x86-64 Linux only |
| SQLite | No binding found; calls to C are possible but unverified |
| HTTP server | Sockets in the standard library; no HTTP server found |
| Dependencies | No package registry; Bazel monorepo assumed |
| Setup | Bootstrap documented as 4–6 hours on 12 cores with 32 GiB RAM |
| Stability | Research preview, unmaintained, "should not be used for deployment" |

**No component uses it.** The only plausible candidate is the pure projection in `knowledge.py`,
where "no output depends on a row later than N" is a real theorem. It would need Linux and a process
boundary, for a property the gate and tests already cover. Worth revisiting as an experiment.

## 2. Python with Flask, SQLite, and browser-native JavaScript

Python ships a mature SQLite binding that exposes the authorizer hook (decision 3), and is a good fit
for later EPUB and AI work. Flask is the only runtime dependency. TypeScript on Node was the
runner-up: one language throughout, but its built-in SQLite module is younger.

The UI is plain ES modules with no build step. Cost: no static types in the browser code. Revisit if
the UI outgrows roughly a dozen files.

## 3. Spoiler safety is enforced by SQLite, not by convention

Alternatives: filter in every query (one mistake leaks), or a repository class (bypassable by the
next query someone writes). Temporary views plus an authorizer make an unfiltered read fail.

## 4. One assertions table

Names, facts, relationships and identities share the same dating, provenance, verification and
supersession rules. Four tables would mean four places to get visibility right.

## 5. Rebuild on read; no cached snapshots

A view loads all visible rows for one fiction and computes in memory. There is no cache to go stale.
Revisit if a world reaches tens of thousands of assertions.

## 6. Search scans the projection instead of using FTS5

An FTS index would contain future text, and its ranking statistics would be influenced by it. Scanning
the gated projection cannot leak, and also respects identity merges. Cost: no stemming or fuzzy match.

## 7. Views cannot go past recorded progress

Looking ahead means advancing progress, which is deliberate and recorded.

## 8. Supersession is explicit

Two facts with the same label do not replace each other automatically, because a character can have
two occupations. The UI offers existing facts to replace.

## 9. Extraction works by copy and paste

The app writes a request and reads a reply; the reader carries both. This needs no key, account or
provider, and makes it obvious when text leaves the computer. Cost: manual steps for each chapter.

## 10. Responses cannot date, verify or attribute their records

Those fields decide what is a spoiler and what is trusted, so the app sets them: the processed chapter,
`unverified`, and the extractor's origin. Only the reader can change the first two.

## 11. Proposals are separate tables, not assertions with a "pending" flag

A flag would have to be remembered in every query. Separate tables cannot leak into the codex.

## 12. Reversal keeps what the reader has touched

Undoing a batch exactly would destroy later edits and orphan later records. Anything edited, verified or
relied on stays, and the dialog always says so, whether or not it applies, since a specific warning could
reveal later chapters.

## 13. Export and import of one world is deferred

Investigated, not built. A useful file must carry the full history, or the importer loses chapter views.
So it contains spoilers and must say so in its name, its contents and the dialog. Import must assign
new ids to entries, assertions, links, proposals and the references inside proposal JSON. Whole-database
backups cover data safety meanwhile. A "share as of chapter N" export could be built from the projection.

## 14. Browser tests use Node's test runner, optionally

Two modules hold logic worth testing without a browser. `tests/test_browser.py` runs them if Node is
present and skips otherwise. The app itself does not use Node.

## Open questions

- **Chapter renumbering.** Royal Road authors insert, merge and remove chapters. The schema can
  cascade a renumber; there is no UI for it yet.
- **Ordering within a chapter.** Entry order is used. Sub-chapter positions are not modelled.
- **Volumes and arcs.** Not modelled.
- **Royal Road's terms.** Unread; see ARCHITECTURE.md.
