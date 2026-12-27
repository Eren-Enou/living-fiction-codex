# Data model

The schema is in [`codex/schema.sql`](../codex/schema.sql) and
[`codex/schema_002_extraction.sql`](../codex/schema_002_extraction.sql). This explains why it looks that way.

## Core idea

An entry (a character, a place, a mystery) stores almost nothing itself: only its kind and the
chapter in which the reader first meets it. Everything else, **including its name**, is a dated
*assertion*. A view at chapter *N* is rebuilt from the assertions known by *N*.

## Tables

| Table | Holds |
|---|---|
| `fictions` | Library metadata, status, current progress |
| `reading_sessions` | One row per progress update |
| `chapters` | Number, title, optional text and link, `processed_at` |
| `entities` | Kind and `introduced_in` |
| `assertions` | Every piece of knowledge: names, facts, relationships, identity reveals |
| `assertion_links` | "supersedes" and "conflicts with" between assertions |
| `notes` | Personal notes, dated by chapter |
| `batches` | One imported extraction response: chapter, extractor, fingerprint |
| `proposals` | Suggestions in a batch: kind, data as JSON, state |
| `proposal_results` | What accepting a proposal added, so it can be reversed |

### Isolation

Foreign keys are composite: an assertion references `(fiction_id, subject_id)`, not just
`subject_id`. SQLite itself rejects a link between two worlds.

### Chapters

`known_from` references `chapters(fiction_id, number)` with `ON UPDATE CASCADE`, so renumbering a
chapter can carry its knowledge along. Chapter 0 means "known before reading" (the blurb).

## Assertions

| Column | Meaning |
|---|---|
| `kind` | `name`, `fact`, `relationship`, `identity` |
| `subject_id` | The entry it is about |
| `predicate` | Label: `occupation`, `ally of`; for names, `primary` or `alias` |
| `value` | Text of the fact or name; optional detail on a relationship |
| `object_id` | The other entry, for relationships and identities |
| `known_from` | Chapter in which the reader learns it |
| `basis` | `narrative` (the text says so), `interpretation` (inferred), `theory` (a reader's guess) |
| `status` | `verified` or `unverified`. Only narrative assertions can be verified |
| `origin` | `reader`, `ai` or `import`: who recorded it |
| `source_note` | Quote or locator supporting it |

`basis` and `origin` are separate because they answer different questions. An AI can extract a plain
narrative fact, and a reader can record an interpretation.

### `known_from` is reader time, not story time

It records when the reader finds out, not when it happened. A flashback in chapter 60 to a childhood
event is `known_from = 60`.

## Supersession

A link from a newer assertion to an older one has a mode:

- `changed`: the old one was true and no longer is (allies became enemies).
- `corrected`: the old one was never true (the merchant was always royalty).
- `conflicts`: both stand, unresolved. Neither is hidden.

A link takes effect only when **both** ends are visible. At chapter 40 the merchant fact is simply
current; nothing hints that a replacement exists. Theories and interpretations can conflict with
narrative assertions but cannot supersede them.

Any visible superseder retires its target, even if that superseder is itself later superseded.

## Identity reveals

An `identity` assertion says the subject *is* the object. From its chapter on, the projection merges
both entries under the object: names become aliases, facts and relationships combine. Before it they
are two unrelated entries, in search and in the graph too. If a later assertion supersedes the
identity (a false reveal), the entries separate again. An identity *theory* never merges anything.

## Visibility rule

```
assertion visible at N  ⇔  known_from ≤ N
                        ∧  subject.introduced_in ≤ N
                        ∧  (object is null ∨ object.introduced_in ≤ N)
                        ∧  nothing involved is deleted
```

## Proposals

A proposal belongs to a batch, and a batch to one chapter of one fiction; both are visible only from that
chapter on. `data` is JSON because it may refer to things that do not exist yet: `{"id"}` is an entry,
`{"key"}` another proposal in the batch, `{"name"}` something the reader must settle. Proposals become
ordinary `entities` and `assertions` when accepted.

A batch is unique per fiction, chapter and fingerprint (a hash of its normalized content), which is what
stops repeated imports. States and transitions are in [EXTRACTION.md](EXTRACTION.md#lifecycle-of-a-proposal).

`processed_at` is set by the reader and says nothing about progress, which is `fictions.current_chapter`.

## Mysteries and theories

A mystery is an entry of kind `mystery`. It is outstanding until a current narrative fact labelled
`resolution` is visible. A theory is any assertion with `basis = 'theory'`, attached to whichever
entry it concerns.

## Deletion

Deletes set `deleted_at` and can be undone. This also avoids a spoiler: a hard delete at chapter 40
would either destroy later knowledge silently or have to warn that it exists.
