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
the UI outgrows roughly a dozen files.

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

## 9. Extraction works by copy and paste

The app writes a request and reads a reply; the reader carries both. This needs no key, account or
provider, and makes it obvious when text leaves the computer. Cost: manual steps for each chapter.

## 10. Responses cannot date, verify or attribute their records

Those fields decide what is a spoiler and what is trusted, so the app sets them: the processed chapter,
`unverified`, and the extractor's origin. Only the reader can change the first two.

## 11. Proposals are separate tables, not assertions with a "pending" flag

A flag would have to be remembered in every query. Separate tables cannot leak into the codex.

## 12. Reversal keeps what the reader has touched

Undoing a batch exactly would destroy later edits and orphan later records. Anything edited, verified or
relied on stays, and the dialog always says so, whether or not it applies, since a specific warning could
reveal later chapters.

## 13. World files carry the full history, and say so

Without it the receiver would lose chapter views. So a complete export contains spoilers, and its name, its
contents and the dialog all say that. Import assigns new ids, including inside proposal data, checks every
type (SQLite does not), and always creates a separate fiction, since merging two histories cannot be done
safely without a person.

## 14. Browser tests use Node's test runner, optionally

Two modules hold logic worth testing without a browser. `tests/test_browser.py` runs them if Node is
present and skips otherwise. The app itself does not use Node.

## 15. A checkpoint dates to the end, not to a guess

For a story joined late, knowledge could be dated to chapter 0, spread out, or dated to the current chapter.
Only the last is true: it was known *by* then. Earlier views are therefore nearly empty, and say why.

## 16. Merging a duplicate changes no records

Rewriting `subject_id` on every record would be simpler to read and impossible to undo. A pointer resolved in
the gate costs one join and reverses exactly.

## 17. Imports fill blanks and never replace

Offering "replace" for each conflict would make a repeated import dangerous. To take the new version, clear
the old text first.

## 18. EPUB is read with the standard library

It is a zip of XHTML. `zipfile`, `xml.etree` and `html.parser` suffice, with limits on size and no entity
declarations. A parsing library would handle stranger books, at the cost of a dependency.

## 19. The local model adapter only talks to this computer

It checks the address, refuses redirects and proxies, and asks Ollama whether the model is remote before
sending text. Decision 9 stands for everything else.

## 20. The phone app is separate and has no server

iOS installs and keeps a web app offline only from an HTTPS address, which the desktop server is not. Hosting that
server would put reading data on someone's computer and need accounts. Static files need neither. The cost is a
second small codebase and no automatic copy between devices: files carry data across.

## 21. Phone records merge by their latest change

No history of changes is kept, so if two devices edit one record, the older edit is lost, and deletions do not travel.
That is enough for backups. Sync would need more.

## 22. The phone ports the projection, and the desktop checks it

A shared implementation would need Python in the browser or a build step. Two implementations can drift, so a test runs
the desktop's own code on demo and random worlds and requires the same answer at every chapter.

## 23. The phone's gate is a module boundary

SQLite can refuse a careless query; IndexedDB cannot. Instead one module reads story records and gives out views, and a
test fails if another module tries. This is weaker than the desktop's authorizer, so the browser test also looks for
later text on every codex screen.

## 24. Phone records are kept beside the desktop's file

Editing the imported file in place would be simpler, until it is imported again. Kept apart, neither can overwrite the
other. The cost is a check that numbers in a new file still mean the same entries.

## 25. The phone hands text over instead of calling a model

A built-in assistant needs a key, a bill and sending reading notes from the app. The clipboard needs none, works with any
assistant, and the reader sees what leaves. The cost is two app switches, so everything on the way is saved.

## 26. A warning, not a promise

No instruction can make a model forget a story. The app guarantees its own text and says plainly that it cannot
guarantee the answer.

## 27. Discussions are not knowledge

They live in their own store, and no view of the codex includes them. The only way from an answer to the codex is a suggestion
the reader accepts, and that starts out unverified.

## 28. Merging on the phone is a record, not a rewrite

The desktop rewrites references and relies on a backup. On the phone a record says that two entries are one, and the
view applies it. Nothing is lost, and removing it separates them.

## 29. Deletions leave a mark, and never act on another copy

Without a mark, an older file silently undoes a deletion. Letting marks delete things elsewhere would be sync, and a wrong
one would destroy records. So a mark only makes an import ask.

## 30. The demo is a title with a fixed id

A separate store would need every screen twice. One id, filtered where totals and files are made, is small enough to test.

## 31. WebKit is tested on GitHub's Macs

WebKit cannot be tested faithfully on Windows without downloading a separate build. Safari's own driver needs no dependency, and also drives the
iPhone Simulator. It is still not a phone.
The simulator sometimes stalls for a minute or more, mostly right after Safari starts: pages never load, or a new service worker
does not start. The walks therefore run twice, warm up first, and compare the app with a worker that keeps a single file.
Because a real phone might stall too, Settings promises offline use only once the offline copy is in charge.

## 32. Taste comes from ratings and from what the reader says

Behaviour is easy to count and says little: serials stop, and people run out of time. So it is shown as a hint and used for nothing. Two rated
stories are a low bar, chosen because personal libraries are small. That is why every tendency names its stories and can be corrected.

## 33. Reasons instead of a score

A number would look more certain than a handful of ratings allows. Counting what speaks for and against a title can be explained in a
sentence. The cost: a title with many tags has more chances to match, and tags that always occur together count twice.

## 34. Personal tags are the collections

A collection is a name given to several stories, and a personal tag does that already. Filtering by tag shows it. A second way to group
would need its own screen, storage and file format.

## 35. A tag is its name

"Dark" as a mood and as a theme is one tag, in the spelling used first. Otherwise ratings would be divided between spellings.

## 36. Storage is asked for again after two seconds

In Edge on a computer, about one start in ten under a stress test waited for ever: the request to open IndexedDB was never answered,
while another one was answered at once. So the app repeats the request, up to five times, and uses the first answer. The same
opening code is in 1.0.0, where the fault has not been seen.

## Open questions

- **Ordering within a chapter.** Entry order is used. Sub-chapter positions are not modelled.
- **Volumes and arcs.** Not modelled on the desktop. The phone app records volumes.
- **Royal Road's terms.** Unread; see ARCHITECTURE.md.
