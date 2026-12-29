# iPhone reading companion: audit and plan

2026-12-27. The project's primary direction is now a personal reading companion for iPhone. It accompanies
reading done elsewhere: Royal Road, web novels, manga, and books. It is not an e-reader.

## Audit

### What exists

A Python and Flask server on one computer, one SQLite file, and a browser interface without a build step.

| Part | Verdict |
|---|---|
| Dated knowledge, spoiler gate, projection (`gate.py`, `knowledge.py`) | **Keep the design.** It is the specification for story reference and the spoiler boundary of the AI companion. The projection is pure and can be ported to JavaScript with the same "every chapter" test |
| World files (`portable.py`) | **Keep.** Already a versioned file for one story, so it is the bridge from desktop to phone |
| Library, progress, notes | **Adapt.** Progress counts whole chapters only: no volumes, pages or chapter 10.5. A note is one kind of text |
| `h()` element builder, per-story colour, serif titles, no framework | **Reuse** |
| Extraction, review queue, chapter import, renumbering, local model | **Leave on the desktop.** They need long text, files and a large screen |
| Desktop interface | **Keep working, no new features.** Nothing is deleted, so existing databases still open |

### Desktop assumptions that conflict with a phone

- The server listens on `127.0.0.1` and refuses other hosts. A phone cannot reach it, and should not need
  a computer that is switched on.
- Every screen is a request to that server, so nothing works offline.
- A header of three rows, a time slider and seven tabs. Small targets, side-by-side columns, dense lists.
- Logging a chapter is a form. On a phone it must be one tap.
- Everything is a web serial. Books and manga do not fit.

### Can it be a web app on iOS?

Yes. No blocker was found.

| Need | On iOS | Source |
|---|---|---|
| Install | Add to Home Screen. From iOS 26 every site added opens as an app by default | [WebKit, Safari 26](https://webkit.org/blog/17333/webkit-features-in-safari-26-0/) |
| Data that stays | Home Screen apps are not subject to Safari's seven-day removal in ordinary use, and may be granted persistent storage (iOS 17 and later) | [WebKit 2020](https://webkit.org/blog/10218/full-third-party-cookie-blocking-and-more/), [WebKit 2023](https://webkit.org/blog/14403/updates-to-storage-policy/) |
| Space | The same quota as Safari: up to 60% of the disk for one site | [WebKit 2023](https://webkit.org/blog/14403/updates-to-storage-policy/) |
| Offline | Service workers, **only over HTTPS** | [MDN](https://developer.mozilla.org/en-US/docs/Web/API/Service_Worker_API) |

The last row decides the architecture. The phone app must be static files on an HTTPS address, with its data
on the phone. Opening the desktop server over home Wi-Fi would give neither installation nor offline use.

### What would justify a native app

- Home Screen widgets, Live Activities, a share-sheet target ("send this page to Codex"), or Siri shortcuts
  become important. A web app cannot offer these on iOS.
- Data is lost in practice despite persistent storage, or automatic iCloud backup is required.
- Reminders must fire without a server. Web push needs one.

A native app needs a Mac and, for lasting installation, a paid developer account. Exported files are plain
JSON, so moving later does not strand anything.

## Decision

A new, separate static app in `phone/`: plain ES modules, IndexedDB, a service worker, no dependencies and
no build step. It shares conventions with the desktop app but no code, since it must be published on its own.

**Only the program is published. Reading data stays on the phone** and leaves it only in a file you export.

## Data

| Record | Holds |
|---|---|
| Title | Format (web serial, manga, book), status, position, and what counts as progress. Optional: tags, and reasons for starting, pausing, finishing or dropping |
| Session | From, to, when. Repeated taps in one sitting are one session |
| Journal entry | Thought, theory, moment or review, with the position at which it was written |
| World | A desktop world file, kept whole |
| Knowledge | An entry, record or merge written on the phone, which may point at a desktop record |
| Discussion | A question with its answer, or a reflection, with topic and position |
| Batch | A request for suggestions, its summary, and what was decided on each |
| Kept question | A question to ask again, for every story |
| Taste | What the reader says about a tag: likes it, would rather not, or no conclusion |
| Deletion | What was deleted and when, without its content |

A **position** has an optional volume, chapter and page, and allows 10.5. A title counts one of them. Its
length is *the latest released* while it is ongoing, and *the total* once finished, so "caught up" is a normal
state and a serial never looks like an incomplete book.

## Phases

1. **Foundation** (done): installable shell, navigation, library, progress, journal, history,
   export and import.
2. **Story reference** (done, approved on an [iPhone](IPHONE_CHECKLIST.md#results)): the desktop's projection on the
   phone, desktop stories, looking back, search, and quick entry. Dates of phone
   records can be corrected, duplicates merged, and a story sent to the desktop as a new one.
3. **AI companion**
   - *3A* (done, approved on an iPhone): text for any assistant by copy and paste, limited to the recorded position; saved
     discussions; suggestions for the codex that the reader decides on.
   - *3B* (done, approved on an iPhone; a week of keeping data and VoiceOver are open): daily use, first use, recovery, release 1.0.0.
   - *Later, perhaps*: an assistant inside the app. Which provider, what it costs and what text leaves the phone each
     need a decision first.
4. **Recommendations**
   - *4A* (prototype on the branch `phase-4a`, not published): tags, taste, what to read next, asking an assistant for ideas. See
     [PHONE.md](PHONE.md#choosing-what-to-read-next).
5. **Perhaps**: sync between devices, catalogue lookup, native packaging.
