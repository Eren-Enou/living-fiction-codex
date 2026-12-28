# The phone app

Static files in `phone/`: plain ES modules, no dependencies, no build step. All data is in IndexedDB on the
phone. No code in it sends data anywhere, and its content security policy limits requests to its own address.

## Layout

| File | Does |
|---|---|
| `model.js` | What reading means: positions, sittings, history, milestones. Pure |
| `backup.js` | The file format, its validation, desktop worlds, merging. Pure |
| `knowledge.js` | The spoiler gate, the view of a story at one point, search, "recently", and composing new records. Pure |
| `worldfile.js` | Checks desktop story files and phone records, by the rules of the desktop's database. Pure |
| `extraction.js` | The request for suggestions, and reading an answer. Follows `codex/extraction/`. Pure |
| `review.js` | Checks suggestions, accepts and takes back, finds duplicates. Follows `codex/review.py`. Pure |
| `talk.js` | The text for a discussion. Pure |
| `transfer.js` | A story file for the desktop, with what was recorded here. Pure |
| `codex.js` | **The only module that reads stored story records, discussions and suggestions.** Hands out views |
| `codexviews.js`, `codexsheets.js` | The codex screens and the panels for writing |
| `talkviews.js`, `talksheets.js` | Discussing, copying and pasting, deciding on suggestions |
| `db.js` | Atomic writes to IndexedDB |
| `store.js` | Records in memory, changed only after storage confirms |
| `ui.js`, `sheets.js`, `views.js`, `settings.js` | Elements, panels, screens |
| `app.js` | Start, navigation, updates |
| `sw.js` | Keeps the program for offline use. Never sees reading data |

## The spoiler boundary

What is stored for a story reaches past the reader's progress. It therefore never leaves `codex.js`. Everything else
calls `codex(titleId, point)`, which refuses to go past the title's own progress and returns a view built by `look`:

1. **Gate**: drop every record, entry, link, note, chapter title and checkpoint learned after the point.
2. **Project**: from copies of what is left, work out names, aliases, revealed identities, what replaced what.
3. Lists, counts, search, suggestions and "recently" take the view, so they have nothing later to show.

`docs/ARCHITECTURE.md` explains the same design on the desktop, which is the specification. The phone must agree with
it at every chapter.

- The codex opens at current progress. Looking back ends when the reader leaves it.
- Discussions and requests for suggestions carry the point they were made at. `codex()` leaves out later ones, uncounted.
- What is typed into a panel is kept as a draft of the point it was typed at, and is not offered at an earlier one.
- Damaged records are reported without a reason, and an import never says how much a file holds.
- Notes from a desktop file that belong to later chapters stay out of the journal until the reader gets there. What was
  written on the phone is never hidden from its writer in the journal.
- A story counts in one unit. Desktop stories count chapters. One started on the phone uses what its title counts.

## Writing things down

*Record* on a title, or + in its codex. A fact, a connection, another name, or "is the same person", learned at a
point the reader has reached; new names ask only what they are. Replacing a record keeps the old one: it *changed*, or
*was never true*, or the two *conflict*. A guess cannot replace what the story says.

Phone records live in their own store and may point at desktop records. They never alter the desktop's file.

### Putting mistakes right

- **Text and point**: tap a record. Moving the first meeting of an entry moves what was learned at that moment too.
  Moving is refused where it would put a record before the entries it is about, or before what it replaces.
- **Duplicates**: *Look for duplicates* in the codex, or *Merge* on an entry. A merge is a record of its own, and changes
  no other, so *Separate* undoes it exactly at any time. It counts from the start, because it is a correction. Two
  people the story reveals to be one are not a duplicate: use *Is the same person*, which starts at the reveal. The app
  refuses to merge entries whose identity is a reveal or a theory.
- Deleting offers *Undo*. Deleting a title asks first.

### To the desktop

*Send to the desktop app*, in the codex, makes a `codex-world` file with the desktop's records, the phone's, and the
journal entries that have a chapter. On the desktop it opens as a **new** story beside the old one. Differences:

- The desktop counts whole chapters. What was learned in 10.5 is dated 11: later, never earlier.
- Discussions, undecided suggestions, ratings and sittings do not fit there and stay here.
- Stories that count pages or volumes cannot be sent.
- Importing that file into the phone that made it adds nothing twice.

## Talking with an assistant

*Discuss* on a title. The app talks to nobody: it writes a text, the reader copies it into any assistant, and pastes the
answer back.

1. Choose a topic, and type a question or leave the suggested one.
2. The panel lists what goes along: people and facts, developments, mysteries, theories. Each can be left out. **Journal
   entries and earlier discussions are listed but never included until chosen.** The whole text can be read and changed.
3. *Copy*. The question is saved as waiting, and the app returns to it if iOS closes it meanwhile (for three hours).
4. *Paste the answer*. Thoughts can be added, and a follow-up takes the discussion along.

**What this cannot do.** An assistant may know the story already. The text tells it not to go past the reader's position, but
nothing can enforce that, and the panel says so. The app only guarantees that *its text* holds nothing later. Answers
are shown as plain text and never become part of the codex.

### Suggestions for the codex

*Find things to record*: a few sentences from memory become a request in the desktop's proposal format. The pasted answer is
untrusted: all of it is checked before any of it is kept. Each suggestion is then added, edited or rejected on its own, and
shows what it would duplicate. What is added is marked *Unverified* until the reader taps *I checked this*. Unchanged, it
can be taken back. See [differences from the desktop](EXTRACTION.md#on-the-phone).

## Rules

- **Run `python tools/stamp_phone.py` after changing anything in `phone/`.** It writes each file's hash and a
  version into `sw.js`. Without it, installed copies never update. A copy fetched halfway through publishing does not
  match its hash and is tried again later. A test checks the stamp.
- Change stored data by adding a numbered step in `db.js`, never by editing an old one. Change the file format
  by raising its version and still reading the old one.
- An imported file is untrusted: every field is checked and rebuilt. Importing never removes anything.
- Moving back is a correction, not reading. Setting a position while adding a title is not reading either.
- A serial is behind or caught up. It is never shown as an unfinished book.

## The exported file

`{ "format": "codex-phone", "version": 3, "exportedAt", "titles", "sessions", "journal", "worlds", "knowledge",
"discussions", "batches" }`. Version 1, without `knowledge`, and version 2, without the last two, are still read.
Records are matched by `id`, and the later `updatedAt` wins. **It is not encrypted.** A deletion is not
recorded, so importing an older file brings a deleted title back.

### Desktop stories

A `codex-world` file is checked completely before anything is stored: types, choices, references, dates that point at
real chapters, duplicates, and records this app does not know. One fault refuses the whole file, and a write is one
transaction, so nothing is ever half imported. Files the desktop exports, complete or "as of" a chapter, are accepted.

| When importing a story that is already here | What happens |
|---|---|
| A title with the same name exists | It asks whether to add the codex to it. Default: yes |
| The phone is further along | Its place stays, and the panel says so |
| The file is further along | It asks. Default: stay, since moving on shows more of the codex |
| A note was edited on the phone | The phone's stays |
| The file leaves out records kept here | It asks. Default: keep the ones here |
| Phone records point at something the file no longer has | The story records here stay, and the panel says so |
| Reading was recorded in both places | The same chapters are counted once |

## Installing

The address is <https://eren-enou.github.io/living-fiction-codex/>. iOS keeps web apps offline only from HTTPS. Open it on the
iPhone in Safari, tap Share, then *Add to Home Screen*, and start it from there before entering anything: what is
entered in Safari may not carry over.

On `NAME.github.io`, all of an account's project pages count as one site and could read each other's stored
data. Host only pages you trust there.

## Publishing

`.github/workflows/pages.yml` publishes `phone/` with GitHub Pages on every push to `main` that changes it, and
refuses if `sw.js` was not stamped. Installed copies then offer *Update* the next time they are opened with a
connection. GitHub can see that the program was downloaded, as with any website, but not what is entered.

## Trying it on a computer

```powershell
python -m http.server 8430 --bind 127.0.0.1 --directory phone
```

Open <http://localhost:8430>. Data there is separate from the phone's.

## Tests

`tests/test_phone_codex.py` compares the phone with the desktop at every chapter of both demo stories and 25 random
worlds, checks that no view depends on later records, and that the phone refuses every damaged file the desktop refuses.
`tests/test_phone_screens.py` walks the codex in a browser with text that names the chapter it belongs to, looking for
any that is too late, then offline, and upgrades phones that hold data from versions 1 and 2. It does the same for every
discussion topic at every point with everything included, and walks from a summary to accepted suggestions.
`tests/test_phone_companion.py` gives the phone and the desktop the same random answers and requires the same judgement,
and opens a file made by the phone with the desktop's own importer.

`tests/phone_model.test.mjs` and `phone_companion.test.mjs` cover the pure modules. `tests/test_phone.py` uses the app in headless Edge or
Chrome, killing the browser between steps: daily use, layout at 320, 375 and 430 pixels in both themes, a
server that refuses to answer, export and import, and an update.

**Not covered: Safari.** Use the [iPhone checklist](IPHONE_CHECKLIST.md).
