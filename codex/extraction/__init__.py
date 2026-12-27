"""Turning a chapter into proposals, whoever or whatever does the reading.

An extractor receives an ExtractionRequest and returns a response document (see format.py). It cannot
save anything: proposals.py validates the document and queues it for review. To add a local model or a
hosted provider, write a class with this shape and list it in the API's `extractors`.
"""

from dataclasses import dataclass
from typing import Protocol

from ..db import Invalid
from ..knowledge import chapter_texts, load
from ..search import fold


@dataclass(frozen=True)
class ExtractionRequest:
    fiction: str
    chapter: int
    chapter_title: str
    text: str
    notes: tuple      # Only what the reader chose to include.
    context: dict     # Knowledge as of this chapter, from the spoiler gate.


class Extractor(Protocol):
    name: str
    origin: str       # Recorded on accepted knowledge: "ai" or "import".

    def extract(self, request: ExtractionRequest) -> dict: ...


def build_request(path, fiction, chapter, include_notes=False):
    """Gather one chapter and what was known by it. The gate refuses chapters not yet read."""
    world = load(path, fiction["id"], chapter)
    record = next((c for c in world["chapters"] if c["number"] == chapter), {"title": ""})
    body = chapter_texts(path, fiction["id"], chapter, only=chapter).get(chapter, "")
    notes = tuple(n["body"] for n in world["notes"] if n["chapter"] == chapter) if include_notes else ()
    if not body and not notes:
        raise Invalid("Add chapter text or an excerpt first, or include your notes for this chapter.")
    source = "\n".join((record["title"], body, *notes))
    return ExtractionRequest(fiction["title"], chapter, record["title"], body, notes,
                             build_context(world, source))


def build_context(world, source):
    """What an extractor needs to know, without the reader's theories or notes.

    Every entry is listed, so references can be made by id. Records are included only for entries the
    text mentions and for open mysteries, which keeps requests small in long stories.
    """
    source = fold(source)
    entries, relevant = [], set()
    for e in world["entries"]:
        entry = {"id": e["id"], "kind": e["kind"], "name": e["name"]}
        if e["aliases"]:
            entry["aliases"] = e["aliases"]
        if e["merged_ids"]:
            entry["same_as"] = [{"id": i, "name": world["own_names"].get(i, "")} for i in e["merged_ids"]]
        entries.append(entry)
        mentioned = any(_mentions(source, name) for name in (e["name"], *e["aliases"]))
        if mentioned or (e["kind"] == "mystery" and not e["resolved"]):
            relevant.add(e["id"])

    records, seen = [], set()
    for e in world["entries"]:
        for a in e["history"]:
            if (a["id"] in seen or a["kind"] == "name" or a["basis"] == "theory"
                    or a["state"] != "current" or not {a["subject"], a["object"]} & relevant):
                continue
            seen.add(a["id"])
            record = {"record": a["id"], "type": a["kind"], "entry": a["subject_id"],
                      "chapter": a["known_from"], "basis": a["basis"]}
            if a["predicate"]:
                record["label"] = a["predicate"]
            if a["object_id"]:
                record["other"] = a["object_id"]
            if a["value"]:
                record["text"] = a["value"]
            records.append(record)
    return {"entries": entries, "records": sorted(records, key=lambda r: r["record"])}


def _mentions(source, name):
    """The full name, or any distinctive word of it."""
    name = fold(name)
    return name in source or any(len(w) > 3 and w in source for w in name.split())
