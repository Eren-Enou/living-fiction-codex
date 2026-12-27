"""Creating, editing and deleting knowledge.

Functions return ids, never stored content, and error messages never describe records the reader may
not have reached. Callers own the transaction.
"""

from .db import Invalid, NotFound
from .knowledge import can_supersede
from .library import get_fiction, set_progress, text, web_link, whole_number

KINDS = ("character", "faction", "location", "species", "power", "item", "event", "term", "mystery")
ASSERTION_KINDS = ("name", "fact", "relationship", "identity")
CHOICES = {
    "basis": ("narrative", "interpretation", "theory"),
    "status": ("unverified", "verified"),
    "origin": ("reader", "ai", "import"),
}
LINK_MODES = ("changed", "corrected", "conflicts")


def ensure_chapter(conn, fiction_id, number):
    whole_number(number, "Chapter")
    conn.execute("INSERT OR IGNORE INTO chapters (fiction_id, number) VALUES (?, ?)",
                 (fiction_id, number))
    return number


def set_chapter(conn, fiction_id, number, data):
    get_fiction(conn, fiction_id)
    ensure_chapter(conn, fiction_id, number)
    for field in ("title", "body"):
        if field in data:
            conn.execute(f"UPDATE chapters SET {field} = ? WHERE fiction_id = ? AND number = ?",
                         (text(data[field], field.capitalize()), fiction_id, number))
    if "source_url" in data:
        conn.execute("UPDATE chapters SET source_url = ? WHERE fiction_id = ? AND number = ?",
                     (web_link(data["source_url"]), fiction_id, number))
    if "processed" in data:
        conn.execute("UPDATE chapters SET processed_at = CASE WHEN ? THEN datetime('now') END"
                     " WHERE fiction_id = ? AND number = ?",
                     (bool(data["processed"]), fiction_id, number))


def mark_processed(conn, fiction_id, numbers):
    """Nothing to extract from these finished chapters, or it is not worth doing."""
    progress = get_fiction(conn, fiction_id)["current_chapter"]
    if not isinstance(numbers, list):
        raise Invalid("Choose which chapters to mark.")
    for number in numbers:
        if whole_number(number, "Chapter") > progress:
            raise Invalid("Only finished chapters can be marked.")
        set_chapter(conn, fiction_id, number, {"processed": True})


def record_chapter(conn, fiction_id, number, data):
    """Save one reading session: chapter details, a note, developments, and optionally progress.

    A development names its entry by `entity_id`, or by `name` and `entry_kind` to create it. Rows that
    use the same new name share one new entry.
    """
    set_chapter(conn, fiction_id, number, data)
    if note := text(data.get("note") or "", "Note"):
        add_note(conn, fiction_id, {"chapter": number, "body": note})
    _add_developments(conn, fiction_id, number, data.get("developments"), "verified")
    if data.get("finished") and number > get_fiction(conn, fiction_id)["current_chapter"]:
        set_progress(conn, fiction_id, number)


def set_checkpoint(conn, fiction_id, data):
    """Record what is known by a chapter without saying when each part was learned.

    Everything is dated to the checkpoint itself, the latest it can have been learned, and starts
    unverified, because it comes from memory. Dating a record earlier later on makes the history finer.
    """
    fiction = get_fiction(conn, fiction_id)
    chapter = whole_number(data.get("chapter", fiction["current_chapter"]), "Chapter")
    if not 1 <= chapter <= fiction["current_chapter"]:
        raise Invalid("A checkpoint records what you already know, so choose a chapter you have finished.")
    ensure_chapter(conn, fiction_id, chapter)
    before = conn.execute("SELECT since, recap FROM checkpoints WHERE fiction_id = ? AND chapter = ?",
                          (fiction_id, chapter)).fetchone()
    since = data.get("since")
    if since is None:
        since = before["since"] if before else 1 + conn.execute(
            "SELECT coalesce(max(chapter), 0) FROM checkpoints WHERE fiction_id = ? AND chapter < ?",
            (fiction_id, chapter)).fetchone()[0]
    if whole_number(since, "First chapter") > chapter:
        raise Invalid("The first chapter covered cannot come after the checkpoint.")
    recap = text(data["recap"], "Recap") if "recap" in data else before["recap"] if before else ""
    conn.execute(
        """INSERT INTO checkpoints (fiction_id, chapter, since, recap) VALUES (?, ?, ?, ?)
           ON CONFLICT (fiction_id, chapter) DO UPDATE SET since = excluded.since, recap = excluded.recap""",
        (fiction_id, chapter, since, recap))
    _add_developments(conn, fiction_id, chapter, data.get("developments"), "unverified")
    return chapter


def remove_checkpoint(conn, fiction_id, chapter):
    """Forget that history is incomplete. The records themselves stay."""
    if chapter > get_fiction(conn, fiction_id)["current_chapter"] or not conn.execute(
            "DELETE FROM checkpoints WHERE fiction_id = ? AND chapter = ?", (fiction_id, chapter)).rowcount:
        raise NotFound("There is no checkpoint at that chapter.")


def _add_developments(conn, fiction_id, number, developments, status):
    created = {}

    def entry(ref):
        if not isinstance(ref, dict):
            raise Invalid("Choose who or what each development is about.")
        if ref.get("entity_id") is not None:
            return ref["entity_id"]
        name = text(ref.get("name") or "", "Name", required=True)
        if name.casefold() not in created:
            created[name.casefold()] = create_entry(conn, fiction_id, {
                "kind": ref.get("entry_kind"), "name": name, "introduced_in": number,
                "summary": ref.get("summary") or "", "status": status})
        return created[name.casefold()]

    developments = developments or []
    if not isinstance(developments, list) or not all(isinstance(row, dict) for row in developments):
        raise Invalid("Developments must be a list.")
    for row in developments:
        subject = entry(row.get("about"))
        if row.get("kind") in ("fact", "relationship"):
            add_assertion(conn, fiction_id, {
                "kind": row["kind"], "subject_id": subject, "predicate": row.get("label"),
                "value": row.get("text"), "known_from": number, "status": status,
                "object_id": entry(row.get("other")) if row["kind"] == "relationship" else None})
        elif row.get("kind") != "entry":
            raise Invalid("Unknown kind of development.")


# Entries

def create_entry(conn, fiction_id, data):
    progress = get_fiction(conn, fiction_id)["current_chapter"]
    kind = data.get("kind")
    if kind not in KINDS:
        raise Invalid("Choose what kind of entry this is.")
    name = text(data.get("name", ""), "Name", required=True)
    chapter = ensure_chapter(conn, fiction_id, data.get("introduced_in", progress))
    entity_id = conn.execute(
        "INSERT INTO entities (fiction_id, kind, introduced_in) VALUES (?, ?, ?)",
        (fiction_id, kind, chapter)).lastrowid
    shared = {k: data[k] for k in ("status", "origin", "source_note") if k in data}
    add_assertion(conn, fiction_id, {**shared, "kind": "name", "predicate": "primary",
                                     "subject_id": entity_id, "value": name, "known_from": chapter})
    if summary := text(data.get("summary", ""), "Description"):
        add_assertion(conn, fiction_id, {**shared, "kind": "fact", "predicate": "description",
                                         "subject_id": entity_id, "value": summary,
                                         "known_from": chapter})
    return entity_id


def update_entry(conn, fiction_id, entity_id, data):
    entity = _live(conn, "entities", fiction_id, entity_id)
    if "kind" in data:
        if data["kind"] not in KINDS:
            raise Invalid("Choose what kind of entry this is.")
        conn.execute("UPDATE entities SET kind = ? WHERE id = ?", (data["kind"], entity_id))
    if "introduced_in" in data:
        chapter = ensure_chapter(conn, fiction_id, data["introduced_in"])
        conn.execute("UPDATE entities SET introduced_in = ? WHERE id = ?", (chapter, entity_id))
        # What was learned at the introduction moves with it.
        conn.execute("UPDATE assertions SET known_from = ? WHERE subject_id = ? AND known_from = ?",
                     (chapter, entity_id, entity["introduced_in"]))
        _require_name(conn, entity_id)


# Assertions

def add_assertion(conn, fiction_id, data):
    progress = get_fiction(conn, fiction_id)["current_chapter"]
    if data.get("kind") not in ASSERTION_KINDS:
        raise Invalid("Unknown kind of record.")
    # A thought recorded without a date is informed by everything read so far.
    row = _clean_assertion(conn, fiction_id, {"known_from": progress, **data})
    columns = ("fiction_id", *row)
    assertion_id = conn.execute(
        f"INSERT INTO assertions ({', '.join(columns)}) VALUES ({', '.join('?' * len(columns))})",
        (fiction_id, *row.values())).lastrowid
    for link in _links(data):
        link_assertions(conn, fiction_id, assertion_id, link)
    return assertion_id


def update_assertion(conn, fiction_id, assertion_id, data):
    before = _live(conn, "assertions", fiction_id, assertion_id)
    editable = ("predicate", "value", "object_id", "known_from", "basis", "status", "source_note")
    row = _clean_assertion(conn, fiction_id,
                           {**before, **{k: data[k] for k in editable if k in data}})
    if row["basis"] != "narrative" and conn.execute(
            "SELECT 1 FROM assertion_links WHERE source_id = ? AND mode <> 'conflicts'",
            (assertion_id,)).fetchone():
        raise Invalid("This record replaces another. Unlink them before marking it as a guess.")
    if row["known_from"] < before["known_from"] and conn.execute(
            """SELECT 1 FROM assertion_links l JOIN assertions t ON t.id = l.target_id
               WHERE l.source_id = ? AND l.mode <> 'conflicts' AND t.deleted_at IS NULL
                 AND t.known_from > ?""", (assertion_id, row["known_from"])).fetchone():
        raise Invalid("This record replaces something learned after that chapter. Unlink them first.")
    conn.execute(f"UPDATE assertions SET {', '.join(f'{k} = ?' for k in row)} WHERE id = ?",
                 (*row.values(), assertion_id))
    for link in _links(data):
        link_assertions(conn, fiction_id, assertion_id, link)
    _require_name(conn, before["subject_id"])


def _links(data):
    links = data.get("links") or []
    if not isinstance(links, list) or not all(isinstance(link, dict) for link in links):
        raise Invalid("Links to other records must be a list.")
    return links


def _clean_assertion(conn, fiction_id, data):
    kind = data["kind"]
    row = {"kind": kind, "subject_id": data.get("subject_id"), "object_id": None}
    subject = _live(conn, "entities", fiction_id, row["subject_id"])
    row["known_from"] = ensure_chapter(conn, fiction_id, data["known_from"])
    row["source_note"] = text(data.get("source_note") or "", "Source")
    for field, choices in CHOICES.items():
        row[field] = data.get(field, choices[0])
        if row[field] not in choices:
            raise Invalid(f"Unknown {field}.")
    if row["basis"] != "narrative" and row["status"] == "verified":
        raise Invalid("Only what the text states can be verified. Theories and interpretations cannot.")

    needs_label = kind in ("fact", "relationship")
    row["predicate"] = text(data.get("predicate") or "", "Label", required=needs_label)
    row["value"] = text(data.get("value") or "", "Text", required=kind in ("name", "fact"))
    if kind == "name":
        row["predicate"] = row["predicate"] or "alias"
        if row["predicate"] not in ("primary", "alias"):
            raise Invalid("A name is either primary or an alias.")
        if row["basis"] != "narrative":
            raise Invalid("Names come from the text. Record a guess about identity as a theory.")

    introduced = met_in(conn, subject)
    if kind in ("relationship", "identity"):
        other = _live(conn, "entities", fiction_id, data.get("object_id"))
        if other["id"] == subject["id"]:
            raise Invalid("An entry cannot be linked to itself.")
        row["object_id"] = other["id"]
        introduced = max(introduced, met_in(conn, other))
    if row["known_from"] < introduced:
        raise Invalid("Nothing can be known about an entry before the chapter that introduces it.")
    return row


def met_in(conn, entity):
    """When the reader first meets an entry, counting duplicates that were merged into it."""
    kept = entity["same_as"] or entity["id"]
    return conn.execute("SELECT min(introduced_in) FROM entities WHERE (id = ? OR same_as = ?)"
                        " AND (deleted_at IS NULL OR id = ?)", (kept, kept, entity["id"])).fetchone()[0]


def _require_name(conn, entity_id):
    named = conn.execute(
        """SELECT 1 FROM assertions a JOIN entities e ON e.id = a.subject_id
           WHERE e.id = ? AND a.kind = 'name' AND a.predicate = 'primary'
             AND a.deleted_at IS NULL AND a.known_from <= e.introduced_in""", (entity_id,)).fetchone()
    if not named:
        raise Invalid("An entry needs a main name from the chapter that introduces it. "
                      "Edit that name instead.")


# Links between assertions

def link_assertions(conn, fiction_id, source_id, link):
    mode = link.get("mode")
    if mode not in LINK_MODES:
        raise Invalid("Choose how the two records relate.")
    source = _live(conn, "assertions", fiction_id, source_id)
    target = _live(conn, "assertions", fiction_id, link.get("target_id"))
    if source["id"] == target["id"]:
        raise Invalid("A record cannot replace itself.")
    if mode != "conflicts":
        if not can_supersede(source["basis"], target["basis"]):
            raise Invalid("A theory or interpretation cannot replace what the text states. "
                          "Mark them as conflicting instead.")
        if target["known_from"] > source["known_from"]:
            raise Invalid("A record can only replace something learned in the same chapter or earlier.")
        if conn.execute(
                """WITH RECURSIVE older(id) AS (
                       SELECT ? UNION
                       SELECT l.target_id FROM assertion_links l JOIN older ON l.source_id = older.id
                       WHERE l.mode <> 'conflicts')
                   SELECT 1 FROM older WHERE id = ?""", (target["id"], source["id"])).fetchone():
            raise Invalid("Those records already replace each other the other way round.")
    conn.execute("INSERT OR REPLACE INTO assertion_links VALUES (?, ?, ?, ?)",
                 (fiction_id, source["id"], target["id"], mode))


def unlink_assertions(conn, fiction_id, source_id, target_id):
    get_fiction(conn, fiction_id)
    if not conn.execute(
            "DELETE FROM assertion_links WHERE fiction_id = ? AND source_id = ? AND target_id = ?",
            (fiction_id, source_id, target_id)).rowcount:
        raise NotFound("Those records are not linked.")


# Notes

def add_note(conn, fiction_id, data):
    progress = get_fiction(conn, fiction_id)["current_chapter"]
    chapter = ensure_chapter(conn, fiction_id, data.get("chapter", progress))
    entity_id = data.get("entity_id")
    if entity_id is not None:
        if chapter < met_in(conn, _live(conn, "entities", fiction_id, entity_id)):
            raise Invalid("That entry is not introduced yet in the chapter you chose.")
    return conn.execute(
        "INSERT INTO notes (fiction_id, entity_id, chapter, body) VALUES (?, ?, ?, ?)",
        (fiction_id, entity_id, chapter, text(data.get("body", ""), "Note", required=True))).lastrowid


def update_note(conn, fiction_id, note_id, data):
    note = _live(conn, "notes", fiction_id, note_id)
    body = text(data.get("body", note["body"]), "Note", required=True)
    chapter = ensure_chapter(conn, fiction_id, data.get("chapter", note["chapter"]))
    if note["entity_id"] and chapter < met_in(conn, _find(
            conn, "entities", fiction_id, note["entity_id"])):
        raise Invalid("That entry is not introduced yet in the chapter you chose.")
    conn.execute("UPDATE notes SET body = ?, chapter = ? WHERE id = ?", (body, chapter, note_id))


# Deletion is reversible, and never reveals how much else depended on the record.

def set_deleted(conn, table, fiction_id, record_id, deleted):
    assert table in ("entities", "assertions", "notes")
    row = _find(conn, table, fiction_id, record_id)
    conn.execute(f"UPDATE {table} SET deleted_at = CASE WHEN ? THEN datetime('now') END WHERE id = ?",
                 (deleted, record_id))
    if table == "assertions":
        _require_name(conn, row["subject_id"])


def _find(conn, table, fiction_id, record_id):
    get_fiction(conn, fiction_id)  # Records of a removed fiction cannot be changed.
    row = None
    if isinstance(record_id, int) and not isinstance(record_id, bool):
        row = conn.execute(f"SELECT * FROM {table} WHERE fiction_id = ? AND id = ?",
                           (fiction_id, record_id)).fetchone()
    if row is None:
        raise NotFound("That record does not exist in this fiction.")
    return dict(row)


def _live(conn, table, fiction_id, record_id):
    row = _find(conn, table, fiction_id, record_id)
    if row["deleted_at"]:
        raise NotFound("That record was deleted.")
    return row
