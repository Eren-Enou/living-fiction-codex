# Extraction and review

Extraction turns one chapter into **proposals**. A proposal is not knowledge: it stays out of the codex,
search, graph, timeline and refresher until a person accepts it.

## The steps

1. Open a chapter you have finished and save its text, an excerpt, or a note.
2. **Copy extraction request.** It contains the chapter's text, the entries known by that chapter, the
   records about entries the text mentions, and the format below. Your notes are included only if you tick
   the box. Theories are never included.
3. Paste it into an assistant of your choice. **The app sends nothing anywhere.** Whatever you paste
   goes to that assistant's provider, so check you are allowed to share the text.
4. Paste the reply back and choose **Check reply**. Errors list every problem at once. Nothing is saved
   until you choose **Add to review**.
5. Decide in the **Review** tab.

The demo stories also have a built-in extractor that returns prepared answers, so the whole path can be
tried without any AI. It recognizes only the demo text.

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

## Adding an extractor

Write a class with `name`, `origin` and `extract(request) -> dict`, returning the document above. See
`FixtureExtractor` in `codex/extraction/fixture.py` and the protocol in `codex/extraction/__init__.py`.
It receives a finished request and cannot save anything, so validation, review and spoiler rules apply to
it automatically. An extractor that calls a network service must be started by the reader each time and say
where the text goes.
