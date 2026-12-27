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
the UI outgrows a handful of files.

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

## Open questions

- **Chapter renumbering.** Royal Road authors insert, merge and remove chapters. The schema can
  cascade a renumber; there is no UI for it yet.
- **Ordering within a chapter.** Entry order is used. Sub-chapter positions are not modelled.
- **Volumes and arcs.** Not modelled.
- **Royal Road's terms.** Unread; see ARCHITECTURE.md.
