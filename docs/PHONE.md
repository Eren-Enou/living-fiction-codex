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
| `taste.js` | Tags, reasons, ratings, and what they say about the reader. Pure |
| `discover.js` | Filters, ranking, the text that asks for ideas, reading the answer. Pure |
| `discoverviews.js`, `discoversheets.js` | *What to read next*, *Your taste*, and their panels |
| `recap.js` | *Where was I?*, and discussing the last chapter |
| `guide.js`, `demo.js`, `demo-story.js` | The guide and the demo story. `demo-story.js` is written by `tools/make_demo.py` |
| `about.js` | The version, and what is new in it |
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

## The Reading screen

It answers "what do I read next, and where was I?" The story read last leads: its link, its place, one tap for the next chapter,
the last note, *Write*, *Discuss* and *Recap*. Below it, at most two answers or suggestions that wait, then other stories.
It shows no totals. A waiting item belongs to the point it was made at, so moving back takes it away.

*Recap* answers from the reader's own records, offline. Asking an assistant is one tap further.

## The demo story

Made up for this project, and optional. It has the fixed id `demo`, and is left out of history, journal, totals, the
export reminder and exported files. A real story of the same name is never joined to it.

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
4. *Paste the answer* saves what was copied, with *Undo*. If iOS refuses, a box opens to paste into. Copying the app's own
   text back by mistake is noticed.
5. A follow-up in the *same chat* copies only the new question. For a *new chat* the discussion goes along.

*Keep this question* offers it again in every story.

**What this cannot do.** An assistant may know the story already. The text tells it not to go past the reader's position, but
nothing can enforce that, and the panel says so. The app only guarantees that *its text* holds nothing later. Answers
are shown as plain text and never become part of the codex.

### Suggestions for the codex

*Find things to record*: a few sentences from memory become a request in the desktop's proposal format. The pasted answer is
untrusted: all of it is checked before any of it is kept. Each suggestion is then added, edited or rejected on its own, and
shows what it would duplicate. What is added is marked *Unverified* until the reader taps *I checked this*. Unchanged, it
can be taken back. See [differences from the desktop](EXTRACTION.md#on-the-phone).

## Choosing what to read next

*What to read next* in the library. It works from what is on the phone, offline, and names only titles in the library.

### What counts as an opinion

| Recorded | Used as |
|---|---|
| What the reader says about a tag | **Decides**, whatever the ratings say. A difference is pointed out |
| The newest rating of a story | A **tendency** for its tags, once two rated stories share one and clearly agree (three to one) |
| Ratings that disagree | Shown as mixed. Nothing is concluded |
| Finished, or dropped for a reason to do with the story, without a rating | A **hint**. Shown, never used |
| Number of chapters, how often or when somebody reads | Nothing. It depends on time and release schedules |
| What a review or journal entry says | Nothing. It cannot be read reliably, and may hold spoilers |
| Personal tags | Nothing. They are for keeping order |
| The demo story | Nothing |

When two reviews have the same creation time, the first in journal order supplies the rating everywhere.
Tendencies always name their stories. There are no percentages or scores. When the reader likes most of what they rate, the
screens say that ratings tell stories apart only a little.

### Order

Planned stories are grouped: something for and nothing against, both, too little to say, only against. Within a group, what the
reader said counts first, then what ratings suggest, then likeness to enjoyed stories (at least two shared tags), then the time on the list.
Paused stories are judged by their rating, the reason noted, and unread chapters **as last entered by the reader**. A reason ends
with its pause, and stays as an earlier one.

What was never entered is said to be unknown: a title without a length is counted as left out by a length filter, and one added
from an idea has no release status until the reader edits it.

### Asking an assistant for ideas

The reader copies a text, as everywhere. It is made from ratings, tags and picked reasons only, each part and each story can be left out,
and disliked stories, ratings, reasons and the full library are out until chosen. **Journal, reviews, notes, personal tags and position are
never in it.** It forbids spoilers, also about the stories named, and asks for nothing made up. Neither can be enforced.
The request includes only filters for tags still in use and excludes personal tags. If two libraries classify the same tag
differently and either calls it personal, it stays personal.

A pasted list is untrusted. Each suggestion is shown with a warning that it may not exist, nothing is chosen beforehand, and tags are
taken over only if asked.

## Rules

- **Run `python tools/stamp_phone.py` after changing anything in `phone/`.** It writes each file's hash and a
  version into `sw.js`. Without it, installed copies never update. A copy fetched halfway through publishing does not
  match its hash and is tried again later. A test checks the stamp.
- A release raises `VERSION` in `about.js` and adds to `CHANGES` there and to `CHANGELOG.md`. A test compares the two.
- Change stored data by adding a numbered step in `db.js`, never by editing an old one. Change the file format
  by raising its version and still reading the old one.
- An imported file is untrusted: every field is checked and rebuilt. Importing never removes anything.
- Moving back is a correction, not reading. Setting a position while adding a title is not reading either.
- A serial is behind or caught up. It is never shown as an unfinished book.

## The exported file

`{ "format": "codex-phone", "version": 5, "exportedAt", "titles", "sessions", "journal", "worlds", "knowledge",
"discussions", "batches", "presets", "tastes", "deleted" }`. Versions 1 to 4, which lack the later lists, are still read. An older app
refuses a version 5 file and says to update. **The file is not encrypted.** It is read back as a check before it is offered.

`tags`, `reasons` and `unsure` in a title are optional. When a file from before version 5 replaces a title, the ones here stay.

### Importing one

| The file has | What happens |
|---|---|
| Something new | It is added |
| A newer version of a record | It replaces the one here unless it conflicts with verified knowledge or belongs to a different story |
| An older version | It is not used, and counted |
| Something deleted here since | It asks. Default: leave it deleted |
| Deletions made elsewhere | They are remembered, so older files do not bring those back. They never delete anything here |
| Story records that do not fit the ones here | The phone keeps its story records together. The panel reports conflicts the reader can see |

The import summary uses the earlier reading position from the phone and the file. Later records stay out of the counts.
The Import button works even for a file containing only deletion markers or later notes.

Newer means a later `updatedAt`, so a phone with a wrong clock can win or lose unfairly. An import is one write, and *Undo* takes it back
whole. A deletion is kept as an id and a time, without content. **Deletions made before 1.0 left no mark**, so files from
before them still bring those things back.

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

`tests/phone_model.test.mjs`, `phone_companion.test.mjs` and `phone_recovery.test.mjs` cover the pure modules, the last one
files that disagree, are old or are damaged. `tests/test_phone.py` uses the app in headless Edge or
Chrome, killing the browser between steps: daily use, layout at 320, 375 and 430 pixels in both themes, a
server that refuses to answer, export and import, an update, large text, a newcomer's first hour, undoing imports and
deletions, and storage that fails in the middle of a write.

`tests/test_phone_scale.py` uses a library of 300 titles, 20,000 sittings, 5,000 entries, 2,000 discussions and a story of
10,000 records. Times are in [PERFORMANCE.md](PERFORMANCE.md#the-phone-app).

`tests/webkit.py` repeats the walks in Safari on a Mac and in Mobile Safari in the iPhone Simulator, through
`.github/workflows/webkit.yml`.

**No automated test covers a physical iPhone.** Use the [checklist](IPHONE_CHECKLIST.md), which also holds the results so far.
