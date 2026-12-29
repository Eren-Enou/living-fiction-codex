# Living Fiction Codex

A personal reading companion for people following several stories at once: web serials, manga and books. It
does not show the books themselves. It remembers where you are and what you thought. There are two parts:

- **The phone app** (`phone/`), the main direction: your library, progress, journal and history, made for iPhone.
  It works offline and keeps its data on the phone.
- **The desktop codex** (`codex/`): an encyclopedia of each story, shown **as you knew it at any chapter**. Its
  stories open on the phone. Importing chapters in bulk and extracting from their text stay here. See the [plan](docs/MOBILE_PLAN.md).

## The phone app

- **Reading**: what you are in the middle of, with a link to go on. One tap records the next chapter; undo takes it back.
  *Recap* reminds you where you were.
- **Library**: reading, planned, paused, completed, dropped. Serials are *behind* or *caught up*, not unfinished.
- **Codex**: who, what and where in each story, *as you knew it at any chapter*. Import a story from the desktop, or
  write things down on the phone in a few seconds. It never shows anything past your own progress.
- **Discuss**: get a text to paste into ChatGPT, Claude or any other assistant, with your question and only what you know
  so far. Paste the answer back to keep it, or turn a short summary into suggestions for the codex that you accept one
  by one. The app contacts no assistant itself. An assistant may still know the story and spoil it.
- **Journal**: thoughts, theories, moments and reviews, each with the place in the story where you wrote it.
- **History**: days, totals and milestones.
- **Settings**: theme, export and import, a short guide, and a made-up demo story. Your library exists only on your phone, so
  export now and then.

What changed: [Changelog](CHANGELOG.md).

The unpublished `phase-4a` preview adds tags, reading preferences, library filters and suggestions for what to read next.
Personal tags stay out of assistant requests. Backup imports preserve conflicting verified records and count only what
the reader has reached. See [the phone guide](docs/PHONE.md#choosing-what-to-read-next).

**Install it:** open <https://eren-enou.github.io/living-fiction-codex/> in Safari on an iPhone, tap Share, then *Add to Home Screen*. That
address serves only the program; it never receives what you enter. See [The phone app](docs/PHONE.md) for trying it on a computer and what is not yet tested.

# The desktop codex

If a merchant turns out to be royalty in chapter 80, the view at chapter 40 shows a merchant. Search,
aliases, relationship graph and refresher all agree, because later knowledge never leaves the
database.

## Run it

Needs Python 3.12 or newer.

```powershell
uv run python -m codex
```

Or, without uv: `pip install "flask>=3.0"`, then `python -m codex`.

Open <http://localhost:8420> and choose **Add the demo stories**. Your data is one file,
`data/codex.db`. Options: `--db PATH`, `--port N`, `--local-model NAME`.

There are no accounts, API keys, or telemetry. Chapter text and notes are never sent to another computer by the app. The only outside requests are for cover
images, if you add links to them.

## Already part-way through a story?

Add it with the last chapter you finished, and write down what you know. The app dates all of that to where
you are now, says plainly that earlier history is incomplete, and records chapter by chapter from there.
You can also import chapters you have as text, EPUB, JSON, or a list of titles and links.
See [Starting late, importing and moving worlds](docs/IMPORTING.md).

## A reading session

1. **Library**: find a story by title, author or status, then *Resume* it.
2. **Log chapter N** opens the next chapter's page. Add what you like: title, link, a note, a few
   developments, text you are allowed to keep. Saving it as finished moves your progress. To only move
   progress, use *Set progress*.
3. Optionally, **extract knowledge**: copy a request into an assistant you choose, paste its reply back, and
   check it. See [Extraction and review](docs/EXTRACTION.md).
4. **Review** each suggestion: accept, edit, reject, or point it at an entry you already have. Nothing
   enters the codex before that, and a batch can be reversed.

**Chapters** shows what still needs extracting or review, filtered by state and range, and takes you to the
earliest one. The library shows the same counts for every story.

A chapter saved without being finished stays hidden, including from you, until your progress reaches it.

## Explore it

- **Slider**: view the world as of an earlier chapter. It stops at your progress.
- **Refresher**: recent developments, people, open mysteries, how things stand, your notes.
- **Codex**: entries and their facts. *Add fact* can replace an earlier record ("it was true until
  now", or "it was never true") or conflict with it.
- **Reveal identity** (under *More*): from a chapter on, two entries are one person.
- **Merge a duplicate** (also under *More*): for one thing you wrote down twice. It applies at every chapter,
  loses nothing, and can be undone. *Check for duplicates* suggests pairs.
- **Manage** (top): import chapters, change chapter numbers when the author adds or removes some, export the
  world to a file.
- A **mystery** is solved once it has a fact labelled `resolution`.

Each record is marked as stated by the story, an interpretation, or a theory. Records you type start
as verified; accepted suggestions start as unverified until you choose *Mark verified*.

The gate trusts the chapter you give it. A twist typed under chapter 5 is visible at chapter 5.

## Back up and restore

*Back up now* in the library, or:

```powershell
uv run python -m codex backup
```

Backups are checked copies in `backups` beside the database, and can be made while the app runs. One is made
automatically before a database upgrade. To restore, stop the app first:

```powershell
uv run python -m codex restore data/backups/NAME.db
```

The database being replaced is backed up first. **A backup holds every chapter you have recorded, so it
contains spoilers** for anyone who has read less.

## Test it

```powershell
uv run python -m unittest
```

The central test rebuilds each demo story at every chapter and checks that the result is identical to a
database in which later chapters were never recorded. Tests of the browser modules run if Node is installed, and tests of the phone app if Edge or Chrome is.

## Documents

[Phone app](docs/PHONE.md) · [iPhone checklist](docs/IPHONE_CHECKLIST.md) · [Phone plan](docs/MOBILE_PLAN.md) · [Architecture](docs/ARCHITECTURE.md) · [Data model](docs/DATA_MODEL.md) ·
[Extraction and review](docs/EXTRACTION.md) · [Importing](docs/IMPORTING.md) ·
[Local models](docs/LOCAL_MODELS.md) · [Performance](docs/PERFORMANCE.md) · [Decisions](docs/DECISIONS.md) (including why not Rattle) · [Roadmap](docs/ROADMAP.md) ·
[Agent guide](AGENTS.md)
