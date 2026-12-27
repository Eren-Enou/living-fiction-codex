"""The part of a projection that one screen needs. Pure, so nothing here can reach ungated data.

A long story has megabytes of records. Every screen gets a light list of entries, and loads the records
of what it is showing.
"""

from .db import Invalid
from .refresher import refresher

TIMELINE_CHAPTERS = 40


def overview(world):
    return {
        "chapter": world["chapter"],
        "entries": [_brief(e) for e in world["entries"]],
        "own_names": world["own_names"],
        "chapters": world["chapters"],
        "checkpoints": world["checkpoints"],
        "has_notes": bool(world["notes"]),
    }


def _brief(entry):
    facts = entry["facts"]
    gist = next((f for f in facts if f["predicate"] == "description"), facts[0] if facts else None)
    return {**{k: entry[k] for k in ("id", "kind", "name", "aliases", "introduced_in", "merged_ids", "resolved")},
            "gist": gist["value"] if gist else "", "unsure": bool(gist) and gist["status"] != "verified",
            "records": len(entry["history"])}


def entry(world, entry_id):
    """Everything about one entry, or None if it is not known at this chapter."""
    found = next((e for e in world["entries"] if entry_id == e["id"] or entry_id in e["merged_ids"]), None)
    if found is None:  # A link made before two entries were combined.
        kept = next((d["entry_id"] for d in world["duplicates"] if d["id"] == entry_id), None)
        return entry(world, kept) if kept else None
    own = {found["id"], *found["merged_ids"]}
    names = {d["id"]: d for d in world["duplicates"] if d["entry_id"] in own}
    history = found["history"]
    return {
        **_brief(found), "history": history, "linked": linked(world, history),
        "notes": [n for n in world["notes"] if n["entry"] == found["id"]],
        "duplicates": [{"id": d["id"], "entry_id": d["entry_id"], "introduced_in": d["introduced_in"]}
                       for d in names.values()],
    }


def linked(world, records):
    """Records these ones replace or conflict with, by id."""
    wanted = {i for a in records for i in (*a["supersedes"], *a["superseded_by"], *a["conflicts_with"])}
    return {a["id"]: a for a in all_records(world) if a["id"] in wanted}


def all_records(world):
    return {a["id"]: a for e in world["entries"] for a in e["history"]}.values()


def timeline(world, everything=False, before=None):
    """Records by chapter, newest chapters first, a page at a time."""
    kinds = {e["id"]: e["kind"] for e in world["entries"]}
    chapters = {}
    for a in all_records(world):
        if a["basis"] == "theory" or (before is not None and a["known_from"] >= before):
            continue
        event = a["kind"] == "name" and kinds[a["subject"]] == "event"
        if everything or event or a["supersedes"] or a["kind"] == "identity":
            chapters.setdefault(a["known_from"], []).append(a)
    shown = sorted(chapters)[-TIMELINE_CHAPTERS:]
    return {"chapters": [{"chapter": n, "records": sorted(chapters[n], key=lambda a: a["id"])} for n in shown],
            "earlier": len(chapters) > len(shown)}


def detail(world, name, entry_id=None, everything=False, before=None, window=None):
    """What the named screen shows besides the overview."""
    if name == "refresher":
        return refresher(world, window)
    if name == "entry":
        return entry(world, entry_id)
    if name == "relationships":
        return {"relationships": world["relationships"]}
    if name == "timeline":
        return timeline(world, everything, before)
    if name == "thoughts":
        return {"theories": world["theories"], "notes": world["notes"], "linked": linked(world, world["theories"])}
    raise Invalid("Unknown view.")
