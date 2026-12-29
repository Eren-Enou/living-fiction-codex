# Performance

Measured on a synthetic world of 500 chapters (1,500 words each), 500 entries, 10,000 records, 12
identity reveals, 423 replacements and conflicts, and 80 proposal batches (15 undecided). Windows 11
desktop, Python 3.12, in-process requests, so network time is excluded.

```powershell
uv run python -m benchmarks
```

`before` is commit `8facf8c`, one run of each request. `after` is the median of 7.

| Request | Before | After | Size before | Size after |
|---|---|---|---|---|
| World at chapter 500 | 10,613 ms | 132 ms | 11,127 KB | 179 KB |
| World at chapter 250 | 275 ms | 45 ms | 3,002 KB | 87 KB |
| World at chapter 20 | 15 ms | 16 ms | 169 KB | 6 KB |
| Search for a name | 10,937 ms | 172 ms | 11 KB | 11 KB |
| Search, nothing found | 10,724 ms | 160 ms | 0 KB | 0 KB |
| Review queue | over 100 s | 249 ms | not measured | 192 KB |
| Refresher | part of the world | 144 ms | | 219 KB |
| One entry | part of the world | 134 ms | | 197 KB |
| Relationships | part of the world | 139 ms | | 875 KB |
| Library | 21 ms | 14 ms | | |
| Extraction request, chapter 450 | 5,208 ms | 105 ms | 925 KB | 75 KB |

In the browser, from click to drawn: every tab 140 to 310 ms. Moving the slider: 120 to 310 ms,
including a deliberate 90 ms pause while it is being dragged.

## What was slow

1. **One gate view.** `visible_links` made SQLite evaluate the inner view once for every link. Unary `+`
   on the column prevents that plan: 9,948 ms became 21 ms. The rows are identical and the gate is
   unchanged.
2. **Everything was sent to every screen**, including the text of all chapters. A request now returns a
   light list of entries plus the records of one screen (`codex/views.py`). Chapter text is read only for
   search, extraction, and the page of that chapter.
3. **The review queue checked every batch** against its own chapter's world. It now returns counts for
   all batches and checks the one on screen.
4. **Case folding** normalized accents in text that had none. ASCII text now takes a short path.
5. **The browser** drew every relationship, looked entries up by scanning a list, and printed whole
   chapters of records in the refresher. The graph draws 40 entries around a chosen one, the timeline
   shows 40 chapters at a time, and the refresher keeps six records per chapter and counts the rest.

6. **Extraction requests** carried the whole history. They now carry what [EXTRACTION.md](EXTRACTION.md#what-a-request-contains) describes.

All of it still reads through the spoiler gate, and views remain pure functions of gated data. There is
still no cache.

## Regression tests

`tests/test_scale.py` builds this world and fails if a screen takes about ten times its usual time, sends
far more than it shows, or includes chapter text it should not.

## Next limits

Time is mostly rebuilding the projection, about 100 ms per 10,000 records, growing linearly. At
50,000 records, expect half a second per screen. The first remedy would be to compute one entry without
projecting the rest; a cache would come after that, since it can go stale.

## The phone app

300 titles, 20,000 sittings, 5,000 journal entries, 2,000 discussions, and one story of 10,000 records. Measured in headless
Edge on a desktop computer, as it is and with its processor slowed four times. **Not measured on an iPhone.**

| | ms | ms, slowed |
|---|---|---|
| Open the app | 330 | 631 |
| Finish a chapter | 59 | 145 |
| Library | 43 | 242 |
| Journal | 34 | 188 |
| History | 89 | 461 |
| What to read next (1.1.0 preview) | 61 | |
| Your taste (1.1.0 preview) | 29 | |
| Title with a large codex | 30 | 99 |
| Codex, first time | 128 | 581 |
| One chapter back | 29 | 163 |
| Discussions | 27 | 86 |
| Panel for asking | 42 | 224 |
| Export and check (18 MB) | 540 | 1761 |
| Compare a file | 594 | 1978 |
| Restore everything | 2072 | 4968 |

To repeat it: `uv run python -m tests.test_phone_scale`. Startup reads all sittings and entries, so it grows with them.
