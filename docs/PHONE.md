# The phone app

Static files in `phone/`: plain ES modules, no dependencies, no build step. All data is in IndexedDB on the
phone. No code in it sends data anywhere, and its content security policy limits requests to its own address.

## Layout

| File | Does |
|---|---|
| `model.js` | What reading means: positions, sittings, history, milestones. Pure |
| `backup.js` | The file format, its validation, desktop worlds, merging. Pure |
| `db.js` | Atomic writes to IndexedDB |
| `store.js` | Records in memory, changed only after storage confirms |
| `ui.js`, `sheets.js`, `views.js`, `settings.js` | Elements, panels, screens |
| `app.js` | Start, navigation, updates |
| `sw.js` | Keeps the program for offline use. Never sees reading data |

## Rules

- **Run `python tools/stamp_phone.py` after changing anything in `phone/`.** It writes the file list and a
  version into `sw.js`. Without it, installed copies never update. A test checks it.
- Change stored data by adding a numbered step in `db.js`, never by editing an old one. Change the file format
  by raising its version and still reading the old one.
- An imported file is untrusted: every field is checked and rebuilt. Importing never removes anything.
- Moving back is a correction, not reading. Setting a position while adding a title is not reading either.
- A serial is behind or caught up. It is never shown as an unfinished book.

## The exported file

`{ "format": "codex-phone", "version": 1, "exportedAt", "titles", "sessions", "journal", "worlds" }`.
Records are matched by `id`, and the later `updatedAt` wins. **It is not encrypted.** A deletion is not
recorded, so importing an older file brings a deleted title back.

A story exported from the desktop app (`codex-world`) can be imported too. It becomes a title with its
progress, sessions and notes. The rest of the world is kept whole but not shown yet. After you make progress on
the phone, importing the story again does not move it back.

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

`tests/phone_model.test.mjs` covers the pure modules. `tests/test_phone.py` uses the app in headless Edge or
Chrome, killing the browser between steps: daily use, layout at 320, 375 and 430 pixels in both themes, a
server that refuses to answer, export and import, and an update.

**Not covered: Safari.** Check on an iPhone: installing, opening in airplane mode, the keyboard over a panel,
the share sheet, and choosing a cover photo.
