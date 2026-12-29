# Roadmap

The main direction is now the iPhone app. Its phases are in [MOBILE_PLAN.md](MOBILE_PLAN.md).

- **Phase 1, foundation**: built and published. Not yet used on an iPhone.
- **Phase 2, story reference**: built and published: desktop stories, looking back, search, quick entry.
- **Phase 3A, reading companion**: built and published: discussions and suggestions through any assistant, by copy and paste.
- **Phase 3B, daily use**: version 1.0.0. Reading screen, recap, shorter assistant steps, guide and demo, recovery.
- **Phase 4A, choosing what to read next**: a prototype on the branch `phase-4a`. Not merged or published until 1.0.0 has kept data for a week.
- **Next**: use it daily. The [iPhone checklist](IPHONE_CHECKLIST.md#results) is approved, except for a week of keeping data and VoiceOver.

Known gaps: two titles for the same story cannot be merged, and exported files are not encrypted.

The rest of this page is about the desktop app, which is kept working but gets no new features for now.

## Milestone 1: vertical slice (done)

1. Schema with isolation and temporal constraints
2. Spoiler gate and projection
3. Library and authoring
4. Leak tests
5. Search and deterministic refresher
6. Synthetic demonstration fiction
7. API and browser UI: library, codex, graph, timeline, chapter selector

## Milestone 2: chapter to knowledge (done)

1. Chapter page: record a session, with developments, in one form
2. Versioned proposal format, spoiler-safe requests, copy and paste with any assistant
3. Review queue: edit, settle references, duplicates, accept, reject, reverse
4. Library search, filters, sorting, resume
5. Backups, restore, migration tests; second synthetic world

## Milestone 3: many long stories (done)

1. Fast screens at 500 chapters and 10,000 records
2. Checkpoints for stories already under way
3. Importing chapters: text, EPUB, lists, JSON
4. Chapter workspace: states, filters, next chapter, retry
5. Smaller extraction requests, with their size shown
6. Merging duplicates; inserting and removing chapters
7. Exporting and importing one world
8. Optional extraction by a local model

## Set aside

- Try the local model adapter with real models, and record quality and speed
- Extract a chapter in parts when it is too long for one request
- Volumes or arcs

## Later

- Royal Road, only once its terms have been read and allow it, or with permission
- Original worlds (an author's own bible)

## Not planned

Accounts, hosting, sync, or anything requiring a paid service.
