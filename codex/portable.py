"""One world as a file, to move it to another library or to share it.

A complete export holds every chapter's knowledge, including what its owner has not reached, because
without dates and history the receiver could not look back. That is the one place knowledge is read
without the spoiler gate, so the result goes straight to a file and is labelled. An export "as of" a
chapter goes through the gate like any other view.
"""

import json

from .db import Invalid
from .extraction import format as fmt
from .gate import open_gate
from .library import get_fiction, set_progress, web_link

FORMAT, VERSION = "codex-world", 1
FICTION = ("title", "author", "cover_url", "source_url", "status", "current_chapter")
# In an order that satisfies references. Import records are left out: they only serve undo.
TABLES = {
    "chapters": ("number", "title", "body", "source_url", "processed_at"),
    "entities": ("id", "kind", "introduced_in", "same_as"),
    "assertions": ("id", "kind", "subject_id", "predicate", "value", "object_id", "known_from", "basis",
                   "status", "origin", "source_note", "created_at"),
    "assertion_links": ("source_id", "target_id", "mode"),
    "notes": ("id", "entity_id", "chapter", "body", "created_at"),
    "checkpoints": ("chapter", "since", "recap", "created_at"),
    "reading_sessions": ("from_chapter", "to_chapter", "read_at"),
    "batches": ("id", "chapter", "extractor", "origin", "format_version", "fingerprint", "created_at"),
    "proposals": ("id", "batch_id", "key", "kind", "data", "state", "decided_at"),
    "proposal_results": ("proposal_id", "entity_id", "assertion_id", "snapshot"),
}
REFERENCES = {"same_as": "entities", "subject_id": "entities", "object_id": "entities", "entity_id": "entities",
              "source_id": "assertions", "target_id": "assertions", "assertion_id": "assertions",
              "batch_id": "batches", "proposal_id": "proposals"}



def export_everything(conn, fiction_id, text=True, notes=True):
    """Every record that has not been deleted, whatever chapter it belongs to."""
    fiction = get_fiction(conn, fiction_id)
    tables, kept = {}, {}
    for name, columns in TABLES.items():
        has = {r[1] for r in conn.execute(f"PRAGMA table_info({name})")}
        where = "fiction_id = ?" + (" AND deleted_at IS NULL" if "deleted_at" in has else "")
        rows = [dict(r) for r in conn.execute(f"SELECT {', '.join(columns)} FROM {name} WHERE {where}", (fiction_id,))]
        # Anything that points at a deleted record goes with it.
        rows = [r for r in rows if all(r.get(c) is None or r[c] in kept[t] for c, t in REFERENCES.items()
                                       if c in r and t in kept)]
        if name == "entities":
            ids = {r["id"] for r in rows}
            rows = [r for r in rows if r["same_as"] is None or r["same_as"] in ids]
        kept[name] = {r["id"] for r in rows if "id" in r}
        tables[name] = rows
    return _document(fiction, tables, None, text, notes)


def export_known(path, fiction, chapter, text=True, notes=True):
    """What the reader knows at one chapter. Safe to give to someone who has read that far."""
    with open_gate(path, fiction["id"], chapter) as (conn, chapter):
        def rows(view, columns):
            return [dict(r) for r in conn.execute(f"SELECT {columns} FROM {view}")]

        tables = {
            "chapters": rows("visible_chapters", "number, title, body, source_url, processed_at"),
            "entities": rows("visible_entities", "id, kind, introduced_in, NULL AS same_as"),
            "assertions": rows("visible_assertions", "id, kind, subject_id, predicate, value, object_id, known_from,"
                                                     " basis, status, origin, source_note"),
            "assertion_links": rows("visible_links", "source_id, target_id, mode"),
            "notes": rows("visible_notes", "id, entity_id, chapter, body, created_at"),
            "checkpoints": rows("visible_checkpoints", "chapter, since, recap")}
    # Two entries merged as duplicates may have had a tie to each other, which now means nothing.
    dropped = {a["id"] for a in tables["assertions"] if a["object_id"] == a["subject_id"]}
    tables["assertions"] = [a for a in tables["assertions"] if a["id"] not in dropped]
    tables["assertion_links"] = [x for x in tables["assertion_links"] if not {x["source_id"], x["target_id"]} & dropped]
    return _document({**fiction, "current_chapter": chapter}, tables, chapter, text, notes)


def _document(fiction, tables, chapter, text, notes):
    if not text:
        tables["chapters"] = [{**r, "body": ""} for r in tables["chapters"]]
    if not notes:
        for name in ("notes", "reading_sessions"):
            tables.pop(name, None)
        tables["checkpoints"] = [{**r, "recap": ""} for r in tables["checkpoints"]]
    return {
        "format": FORMAT, "version": VERSION,
        "spoilers": "SPOILERS: this file contains everything recorded for this story, including chapters its "
                    "owner has not finished." if chapter is None else
                    f"This file contains what is known by chapter {chapter} of the story.",
        "fiction": {k: fiction[k] for k in FICTION}, "tables": tables}


def import_world(conn, document):
    """Add an exported world as a new fiction. It never touches an existing one. Returns its id."""
    fiction, tables = _check(conn, document)
    taken = {r[0].casefold() for r in conn.execute("SELECT title FROM fictions WHERE deleted_at IS NULL")}
    title = fiction["title"].strip()
    if title.casefold() in taken:
        title = next(t for n in range(1, 10**6) if (t := f"{title} (imported{f' {n}' if n > 1 else ''})").casefold() not in taken)
    values = {**fiction, "title": title}
    fiction_id = conn.execute(f"INSERT INTO fictions ({', '.join(FICTION)}) VALUES (?, ?, ?, ?, ?, ?)",
                              [values[k] for k in FICTION]).lastrowid
    new = {"entities": {}, "assertions": {}, "batches": {}, "proposals": {}, "notes": {}}

    def moved(row):
        out = {k: v for k, v in row.items() if k not in ("id", "same_as")}
        for column, table in REFERENCES.items():
            if out.get(column) is not None:
                out[column] = _follow(new[table], out[column])
        return out

    chapter_of = {b["id"]: b["chapter"] for b in tables.get("batches", ())}
    for name in TABLES:
        for row in tables.get(name, ()):
            out = moved(row)
            if name == "proposals":
                out["data"] = _proposal(row, chapter_of.get(row["batch_id"], 0), new)
            if name == "proposal_results":
                out["snapshot"] = _snapshot(row["snapshot"], new["entities"])
            columns = ("fiction_id", *out)
            made = conn.execute(f"INSERT INTO {name} ({', '.join(columns)}) VALUES ({', '.join('?' * len(columns))})",
                                (fiction_id, *out.values())).lastrowid
            if "id" in row:
                new[name][row["id"]] = made
        if name == "entities":
            duplicates = {r["id"] for r in tables.get(name, ()) if r["same_as"] is not None}
            for row in tables.get(name, ()):
                if row["same_as"] is not None:
                    if row["same_as"] in duplicates:
                        raise _damaged()
                    conn.execute("UPDATE entities SET same_as = ? WHERE id = ?",
                                 (_follow(new[name], row["same_as"]), new[name][row["id"]]))
    if not tables.get("reading_sessions") and fiction["current_chapter"]:
        set_progress(conn, fiction_id, fiction["current_chapter"])
    if conn.execute("PRAGMA foreign_key_check").fetchone():
        raise _damaged()
    return fiction_id


def _damaged(detail=None):
    return Invalid("This world file is damaged. Nothing was imported.", [detail] if detail else ())


def _follow(ids, old):
    if old not in ids:
        raise _damaged("It refers to a record that is not in the file.")
    return ids[old]


def _check(conn, document):
    if not isinstance(document, dict) or document.get("format") != FORMAT:
        raise Invalid("This is not a Codex world file.")
    if document.get("version") != VERSION:
        raise Invalid(f"This file uses a version this app cannot read. It reads version {VERSION}.")
    fiction, tables = document.get("fiction"), document.get("tables")
    if not isinstance(fiction, dict) or not isinstance(tables, dict) or set(tables) - set(TABLES):
        raise _damaged()
    fiction = _row(conn, "fictions", FICTION, fiction)
    if not fiction["title"].strip() or not 0 <= fiction["current_chapter"] <= 1_000_000:
        raise _damaged("The title or progress is missing.")
    for key in ("cover_url", "source_url"):
        web_link(fiction[key])
    checked = {}
    for name, rows in tables.items():
        if not isinstance(rows, list):
            raise _damaged(f"“{name}” must be a list.")
        checked[name] = [_row(conn, name, TABLES[name], r) for r in rows]
        ids = [r["id"] for r in checked[name] if "id" in r]
        if len(ids) != len(set(ids)):
            raise _damaged(f"“{name}” has the same record twice.")
    for row in checked.get("chapters", ()):
        web_link(row["source_url"])
        if row["number"] > 1_000_000:
            raise _damaged("A chapter number is too large.")
    return fiction, checked


def _row(conn, table, columns, row):
    """SQLite stores any type in any column, so types are checked here."""
    if not isinstance(row, dict) or set(row) - set(columns):
        raise _damaged(f"“{table}” has a record this app does not understand.")
    out = {}
    for r in conn.execute(f"PRAGMA table_info({table})"):
        name, kind, required, default = r[1], r[2], r[3], r[4]
        if name not in columns or (name not in row and default is not None):
            continue
        value = row.get(name)
        right = type(value) is (int if kind == "INTEGER" else str) or (value is None and not required and name != "id")
        if not right or (type(value) is int and abs(value) >= 2**63):
            raise _damaged(f"“{table}” has a record with a wrong “{name}”.")
        out[name] = value
    return out


def _proposal(row, chapter, new):
    """Check stored proposal data as if the reader had typed it, and point it at the new ids."""
    try:
        data = json.loads(row["data"])
        for field in ("subject", "object"):
            if isinstance(data.get(field), dict) and "id" in data[field]:
                known = new["entities"].get(data[field]["id"])
                data[field] = {"id": known} if known else {"name": "a deleted entry"}
        if data.get("existing") is not None:
            data["existing"] = new["entities"].get(data["existing"])
        if "links" in data:
            data["links"] = [{**x, "record": new["assertions"][x["record"]]} if "record" in x else x
                             for x in data["links"] if "record" not in x or x["record"] in new["assertions"]]
        return json.dumps(fmt.clean(row["kind"], data, chapter), ensure_ascii=False)
    except (Invalid, ValueError, TypeError, AttributeError, KeyError, RecursionError):
        raise _damaged("A proposal in it cannot be read.") from None


def _snapshot(text, entities):
    """See proposals._snapshot. If it cannot be read, reversing simply keeps the record."""
    try:
        values = json.loads(text)
        values[0], values[3] = entities[values[0]], entities[values[3]] if values[3] else None
        return json.dumps(values, ensure_ascii=False)
    except (ValueError, TypeError, KeyError, IndexError, RecursionError):
        return ""
