# Extraction and review

Extraction turns one chapter into **proposals**. A proposal is not knowledge: it stays out of the codex,
search, graph, timeline and refresher until a person accepts it.

## The steps

1. Open a chapter you have finished and save its text, an excerpt, or a note.
2. **Copy extraction request.** It contains the chapter's text, [what is known by that chapter](#what-a-request-contains),
   and the format below. Your notes are included only if you tick
   the box. Theories are never included.
3. Paste it into an assistant of your choice. **The app sends nothing anywhere.** Whatever you paste
   goes to that assistant's provider, so check you are allowed to share the text.
4. Paste the reply back and choose **Check reply**. Errors list every problem at once. Nothing is saved
   until you choose **Add to review**.
5. Decide in the **Review** tab.

A story joined late can extract the recap of its checkpoint in the same way. [A local model](LOCAL_MODELS.md)
can take the place of steps 2 to 4.

The demo stories also have a built-in extractor that returns prepared answers, so the whole path can be
tried without any AI. It recognizes only the demo text.

## What a request contains

A long story's history does not fit in a request, so it is chosen, and never cut without saying so:

- **Every entry** is listed with its id, name and aliases, so any reference can be settled.
- **Entries the text mentions** also get up to 12 records: ties between them, reveals and the latest record
  under each label first, then the most recent. One word of a name is enough if few entries share it.
- **Open mysteries** get up to 3 records.
- `left_out` gives the number of older records missing for each entry, and the rules explain it.

The page shows the approximate size and warns above 80,000 characters (about 20,000 tokens). The choice uses
only what the gate returns for that chapter.

## Working through a backlog

Chapters are processed one at a time, earliest first, because each request builds on what was accepted before.
The app offers the earliest unfinished chapter next, and says so if you skip ahead. It never puts two
chapters in one request.

| State | Meaning |
|---|---|
| To extract | Has text, notes or a recap, and no proposals yet |
| Failed | The last automatic extraction did not work. The reason is shown, and you can try again |
| To review | Proposals are pending |
| Processed | All are decided, or you marked it |

## Response format, version 1

`codex/extraction/format.py` is the definition. The JSON schema in each request and the parser are both
derived from it. Text around the JSON, such as a code fence, is ignored.

```json
{
  "format": "codex-proposals",
  "version": 1,
  "fiction": "Glass Orchard",
  "chapter": 2,
  "entities": [
    {"key": "tamsin", "kind": "character", "name": "Tamsin", "description": "A buyer."}
  ],
  "names": [
    {"entry": 4, "name": "The Warden", "main": false}
  ],
  "facts": [
    {"key": "quit", "entry": "Tam", "label": "occupation", "text": "None. He quit.",
     "basis": "narrative", "quote": "Tam quits.",
     "replaces": [{"record": 12, "how": "changed"}]}
  ],
  "relationships": [
    {"from": "tamsin", "label": "distrusts", "to": 4, "basis": "interpretation"}
  ],
  "identities": []
}
```

- `fiction` and `chapter` must match the page you paste into. This catches a reply pasted into the
  wrong world.
- **References** (`entry`, `from`, `to`, `is`) are an entry id from the request, a `key` from the same
  response, or a name. A name that matches no entry, or several, waits for your choice.
- **`replaces`** names a record id or a `key`. `how` is `changed`, `corrected` or `conflicts`
  ([meaning](DATA_MODEL.md#supersession)).
- **`basis`** is `narrative`, `interpretation` or `theory`.
- The response cannot set a chapter for each record, a verification status, or an origin. Everything is
  dated to the chapter it came from; you can move it earlier in review.
- Unknown fields are ignored and listed. A reply may hold 500 proposals.

A breaking change to the format needs a new version number. The parser refuses versions it does not know.

## Lifecycle of a proposal

```
import ─► pending ─► accepted ─► reversed
             │  ▲                    │
             ▼  └────────────────────┤ reconsider
          rejected ──────────────────┘
```

- **Import** is all or nothing. Importing the same content for the same chapter again adds nothing, even
  if formatting differs.
- **Pending** proposals are checked again each time they are shown, because the codex may have changed.
  They can be edited. A possible duplicate is flagged, with a button to use the existing entry instead.
- **Accept** adds everything selected, or nothing. A proposal that relies on another takes it along. *Accept
  ready* leaves out anything with a problem or warning.
- **Accepted records are always `unverified`**, with origin `ai` (or `import` for the demo extractor).
  *Mark verified* in the codex is a separate decision.
- **Reverse** removes what a batch added; whatever it replaced becomes current again. Records you have
  since edited or verified, and entries that other records or notes rely on, are kept.

A chapter shows **To review** while proposals are pending, and **Processed** once all are decided or you
mark it so. This is separate from reading progress.

## Spoilers

- Requests are built through the spoiler gate at the chapter being processed, so processing chapter 5
  after reading chapter 40 sends only what was known by chapter 5.
- The queue, its counts and its messages are also read through the gate. Viewing chapter 4 does not
  reveal that chapter 5 has proposals.
- If a proposal refers to an id that is hidden, belongs to another world, or never existed, the message
  is the same.
- An assistant may know a published story and add things from later chapters. The app cannot detect
  this. The request tells it not to; the quote field and your review are the check.

## On the phone

`phone/extraction.js` and `phone/review.js` use the same format, version 1, and must judge as the desktop does;
`tests/test_phone_companion.py` compares them. What differs:

- The material is the reader's own summary, not chapter text, and the request says so.
- `chapter` is the reader's position in whatever the title counts. It may be a decimal, such as 10.5.
- Phone records have long ids. A request gives them numbers, kept with the request, so an answer still fits after
  copying again.
- What is accepted stays *Unverified* until the reader says it was checked, one record at a time.
- A request belongs to a point, not to a stored chapter. There is no queue and no extractor on the phone.

## Adding an extractor

Write a class with `name`, `origin` and `extract(request) -> dict`, returning the document above. See
`FixtureExtractor` in `codex/extraction/fixture.py` and the protocol in `codex/extraction/__init__.py`.
It receives a finished request and cannot save anything, so validation, review and spoiler rules apply to
it automatically. An extractor that calls a network service must be started by the reader each time and say
where the text goes.
