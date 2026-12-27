# Starting late, importing and moving worlds

## Starting part-way through a story

Add the fiction with the last chapter you finished. The app then asks what you know so far: a recap in
your own words, and any people, facts, relationships and mysteries. This is a **checkpoint**.

- Everything in it is dated to the checkpoint's chapter, because nobody noted when each part was revealed.
  The app marks it "by ch 100" instead of "ch 100", and earlier views say that history is missing.
- It starts unverified, since it comes from memory.
- If you know when something was revealed, edit its *Known from chapter*. History becomes finer that way.
- The recap can be extracted like a chapter. The request says it covers many chapters at once and forbids
  guessing when things happened.
- After a long break in recording, make another checkpoint. It covers only the chapters since the last one.

## Importing chapters

*Manage → Import chapters*. Import only material you have and may keep.

| Source | Form |
|---|---|
| Text | A heading line before each chapter: `Chapter 12`, `Chapter 12: The Bridge`, `## Chapter 12 - The Bridge`, `=== Chapter 12 ===` |
| EPUB | Any book without copy protection. Protected books are refused |
| List | One chapter per line: `12 \| The Bridge \| https://… \| My note`. Tabs work too |
| JSON | Below |

```json
{"format": "codex-chapters", "version": 1,
 "chapters": [{"number": 12, "title": "The Bridge", "url": "https://example.com/12", "text": "…", "note": "…"}]}
```

The preview shows what each chapter would add. You can change numbers, leave chapters out, or number them
in order. Then:

- **Nothing you have is replaced.** Only empty titles, texts and links are filled in. Importing the same
  file again adds nothing.
- **It is all or nothing.** One problem stops the import, and every problem is listed.
- **Progress does not move.** Chapters past it are stored but hidden, even in the preview, until you
  finish them.
- **It can be undone** from the same page. Anything you changed since is kept.

A new kind of source is one function that returns `Draft`s, listed in `ADAPTERS` in
`codex/intake/__init__.py`.

## Moving a world

*Manage → Export this world* writes one JSON file; *Import a world* in the library reads it. An import is
always a new story and never changes an existing one.

- **Everything**: the full dated history, so that earlier views keep working. It contains spoilers, and
  its file name and first lines say so.
- **Only what is known by chapter N**: built through the spoiler gate, for someone who has read that far.

Chapter text is left out unless you include it. Notes and recaps can be left out. Deleted records and the
record of past imports are never included.
