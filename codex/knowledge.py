"""Rebuild what the reader knows from gated rows. Pure apart from the reads in `load`."""

from .gate import open_gate


def load(path, fiction_id, chapter=None):
    """The reader's knowledge of one fiction at one chapter."""
    with open_gate(path, fiction_id, chapter) as (conn, chapter):
        def rows(table, order, columns="*"):
            return [dict(r) for r in conn.execute(f"SELECT {columns} FROM {table} ORDER BY {order}")]

        return project(
            chapter,
            rows("visible_entities", "id"),
            rows("visible_assertions", "known_from, id"),
            rows("visible_links", "source_id, target_id"),
            # Bodies are large and rarely needed: see chapter_texts.
            rows("visible_chapters", "number", "number, title, source_url, processed_at,"
                 " processing_error, body <> '' AS has_text"),
            rows("visible_notes", "chapter, id"),
            rows("visible_duplicates", "id"),
            rows("visible_checkpoints", "chapter"),
        )


def chapter_texts(path, fiction_id, chapter=None, only=None):
    """{number: text} for the chapters known at `chapter`, or for just one of them."""
    with open_gate(path, fiction_id, chapter) as (conn, _):
        return {r["number"]: r["body"] for r in conn.execute(
            "SELECT number, body FROM visible_chapters WHERE body <> '' AND (? IS NULL OR number = ?)"
            " ORDER BY number", (only, only))}


def project(chapter, entities, assertions, links, chapters, notes, duplicates=(), checkpoints=()):
    _apply_links(entities, assertions, links)
    root = _merge_identities(entities, assertions)

    entries = {}
    # Roots first, so a merged entry takes its id and kind from the revealed identity.
    for e in sorted(entities, key=lambda e: root[e["id"]] != e["id"]):
        entry = entries.setdefault(root[e["id"]], {
            "id": e["id"], "kind": e["kind"], "introduced_in": e["introduced_in"],
            "merged_ids": [], "history": [],
        })
        entry["introduced_in"] = min(entry["introduced_in"], e["introduced_in"])
        if e["id"] != entry["id"]:
            entry["merged_ids"].append(e["id"])

    # Each entity's own name, which stays distinct after a merge: "The Heron is really Corin".
    own_names = {a["subject_id"]: a["value"] for a in assertions
                 if a["kind"] == "name" and a["predicate"] == "primary" and a["state"] == "current"}
    for a in assertions:  # An entry first met through a duplicate has only that one's name so far.
        if a["kind"] == "name":
            own_names.setdefault(a["subject_id"], a["value"])

    for a in assertions:
        a["subject"] = root[a["subject_id"]]
        a["object"] = root[a["object_id"]] if a["object_id"] else None
        entries[a["subject"]]["history"].append(a)
        if a["object"] and a["object"] != a["subject"]:
            entries[a["object"]]["history"].append(a)

    for entry in entries.values():
        _name(entry)
        facts = [a for a in entry["history"] if a["kind"] == "fact" and a["state"] == "current"]
        entry["facts"] = [a for a in facts if a["basis"] != "theory"]
        entry["resolved"] = entry["kind"] == "mystery" and any(
            a["basis"] == "narrative" and a["predicate"].casefold() == "resolution" for a in facts
        )

    for note in notes:
        note["entry"] = root[note["entity_id"]] if note["entity_id"] else None

    return {
        "chapter": chapter,
        "entries": sorted(entries.values(), key=lambda e: e["name"].casefold()),
        "own_names": own_names,
        "relationships": [
            a for a in assertions
            if a["kind"] == "relationship" and a["state"] == "current"
            and a["basis"] != "theory" and a["object"] != a["subject"]
        ],
        "theories": [a for a in assertions if a["basis"] == "theory"],
        "chapters": chapters,
        "notes": notes,
        "duplicates": list(duplicates),
        "checkpoints": list(checkpoints),
    }


def _apply_links(entities, assertions, links):
    """Set each assertion's state from the links visible at this chapter."""
    by_id = {a["id"]: a for a in assertions}
    introduced = {e["id"]: e["introduced_in"] for e in entities}

    def visible_from(a):
        return max(a["known_from"], introduced[a["subject_id"]], introduced.get(a["object_id"], 0))

    for a in assertions:
        a.update(state="current", superseded_by=[], supersedes=[], conflicts_with=[])
    for link in links:
        source, target = by_id[link["source_id"]], by_id[link["target_id"]]
        if link["mode"] == "conflicts":
            source["conflicts_with"].append(target["id"])
            target["conflicts_with"].append(source["id"])
        # Editing dates can leave a target learned after its replacement. It then stands: nothing is
        # already out of date when the reader first learns it.
        elif (can_supersede(source["basis"], target["basis"])
              and visible_from(target) <= visible_from(source)):
            source["supersedes"].append(target["id"])
            target["superseded_by"].append(source["id"])
            # "Never true" outranks "no longer true" when both apply.
            if target["state"] != "corrected":
                target["state"] = link["mode"]


def can_supersede(newer_basis, older_basis):
    """Guesses and inferences never retire what the text itself says."""
    return newer_basis == "narrative" or older_basis != "narrative"


def _merge_identities(entities, assertions):
    """Map every entity id to the id of the entry it belongs to at this chapter."""
    parent = {e["id"]: e["id"] for e in entities}

    def find(x):
        while parent[x] != x:
            x = parent[x]
        return x

    for a in assertions:
        if a["kind"] == "identity" and a["basis"] == "narrative" and a["state"] == "current":
            subject, target = find(a["subject_id"]), find(a["object_id"])
            if subject != target:
                parent[subject] = target
    return {x: find(x) for x in parent}


def _name(entry):
    """Latest current primary name wins; every other name the reader has met is an alias."""
    names = [a for a in entry["history"] if a["kind"] == "name"]
    # After a merge the revealed identity's own name is preferred over the disguise's.
    primary = [a for a in names if a["predicate"] == "primary" and a["state"] == "current"]
    own = [a for a in primary if a["subject_id"] == entry["id"]]
    chosen = (own or primary or names)[-1:]
    entry["name"] = chosen[0]["value"] if chosen else "Unnamed"
    entry["aliases"] = list(dict.fromkeys(a["value"] for a in names if a["value"] != entry["name"]))
