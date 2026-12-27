# Living Fiction Codex

A local-first companion for readers who juggle several long web serials. It keeps an encyclopedia of
each story and can show it **as you knew it at any chapter**.

If a merchant turns out to be royalty in chapter 80, the view at chapter 40 shows a merchant. Search,
aliases, relationship graph and refresher all agree, because later knowledge never leaves the
database.

## Run it

Needs Python 3.12 or newer.

```powershell
uv run python -m codex
```

Or, without uv: `pip install "flask>=3.0"`, then `python -m codex`.

Open <http://localhost:8420> and choose **Add the demo story**. Your data is one file,
`data/codex.db`. Copy it while the app is stopped to back it up. Options: `--db PATH`, `--port N`.

There are no accounts, API keys, or telemetry. The only outside requests are for cover images, if you
add links to them.

## Use it

- **Slider**: view the world as of an earlier chapter. It stops at your progress.
- **Finished chapter N**: record progress and move the latest view forward.
- **Refresher**: recent developments, people, open mysteries, how things stand, your notes.
- **Codex**: entries and their facts. *Add fact* can replace an earlier record ("it was true until
  now", or "it was never true") or conflict with it.
- **Reveal identity** (under *More*): from a chapter on, two entries are one person.
- A **mystery** is solved once it has a fact labelled `resolution`.

Each record is marked as stated by the story, an interpretation, or a theory. Records you type start
as "verified against the text"; change that in the form if you are unsure.

The gate trusts the chapter you give it. A twist typed under chapter 5 is visible at chapter 5.

## Test it

```powershell
uv run python -m unittest
```

The central test rebuilds the demo at every chapter and checks that the result is identical to a
database in which later chapters were never recorded.

## Documents

[Architecture](docs/ARCHITECTURE.md) · [Data model](docs/DATA_MODEL.md) ·
[Decisions](docs/DECISIONS.md) (including why not Rattle) · [Roadmap](docs/ROADMAP.md) ·
[Agent guide](AGENTS.md)
