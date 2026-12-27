"""Turning a chapter into proposals, whoever or whatever does the reading.

An extractor receives an ExtractionRequest and returns a response document (see format.py). It cannot
save anything: proposals.py validates the document and queues it for review. To add a local model or a
hosted provider, write a class with this shape and list it in the API's `extractors`.
"""

import re
from dataclasses import dataclass
from typing import Protocol

from ..db import Invalid
from ..knowledge import chapter_texts, load
from ..search import fold

RECORDS_PER_ENTRY = 12
PER_OPEN_MYSTERY = 3  # For those the text does not mention, as a reminder of the question.
LARGE = 80_000  # Characters, roughly 20,000 tokens. Many assistants lose track or cut off beyond this.


@dataclass(frozen=True)
class ExtractionRequest:
    fiction: str
    chapter: int
    chapter_title: str
    text: str
    notes: tuple      # Only what the reader chose to include.
    context: dict     # Knowledge as of this chapter, from the spoiler gate.
    recap: str = ""   # The reader's own summary, when this is a checkpoint.
    since: int | None = None  # The first chapter the recap covers.


class Extractor(Protocol):
    name: str
    origin: str       # Recorded on accepted knowledge: "ai" or "import".

    def extract(self, request: ExtractionRequest) -> dict | str: ...


def build_request(path, fiction, chapter, include_notes=False, checkpoint=False):
    """Gather one chapter and what was known by it. The gate refuses chapters not yet read.

    With `checkpoint`, the material is the reader's recap of everything up to that chapter instead.
    """
    world = load(path, fiction["id"], chapter)
    record = next((c for c in world["chapters"] if c["number"] == chapter), {"title": ""})
    notes = tuple(n["body"] for n in world["notes"] if n["chapter"] == chapter) if include_notes else ()
    body, recap, since = "", "", None
    if checkpoint:
        found = next((c for c in world["checkpoints"] if c["chapter"] == chapter), None)
        if not found or not found["recap"]:
            raise Invalid("Write a recap first.")
        recap, since = found["recap"], found["since"]
    else:
        body = chapter_texts(path, fiction["id"], chapter, only=chapter).get(chapter, "")
    if not body and not notes and not recap:
        raise Invalid("Add chapter text or an excerpt first, or include your notes for this chapter.")
    source = "\n".join((record["title"], body, recap, *notes))
    return ExtractionRequest(fiction["title"], chapter, record["title"], body, notes,
                             build_context(world, source), recap, since)


def build_context(world, source):
    """What an extractor needs to know, without the reader's theories or notes.

    Every entry is present with its id, so any reference can be settled: in full if the text mentions it
    or it is an open mystery, otherwise by name only. Records are given for the former. When one has a
    long history, only its latest state and most recent records are given, and `left_out` says how many
    are missing.
    """
    mentioned = _mentioned(world, source)
    relevant = mentioned | {e["id"] for e in world["entries"] if e["kind"] == "mystery" and not e["resolved"]}
    entries, others, records, left_out = [], {}, {}, []
    for e in world["entries"]:
        names = [e["name"], *e["aliases"]]
        if e["id"] not in relevant:
            others.setdefault(e["kind"], []).append([e["id"], *names])
            continue
        entry = {"id": e["id"], "kind": e["kind"], "name": e["name"]}
        if e["aliases"]:
            entry["aliases"] = e["aliases"]
        if e["merged_ids"]:
            entry["same_as"] = [{"id": i, "name": world["own_names"].get(i, "")} for i in e["merged_ids"]]
        entries.append(entry)
        usable = [a for a in e["history"] if a["kind"] != "name" and a["basis"] != "theory" and a["state"] == "current"]
        chosen = _most_useful(usable, relevant, RECORDS_PER_ENTRY if e["id"] in mentioned else PER_OPEN_MYSTERY)
        records.update((a["id"], a) for a in chosen)
        if len(usable) > len(chosen):
            left_out.append({"entry": e["id"], "older_records": len(usable) - len(chosen)})
    context = {"entries": entries, "records": [_record(records[i]) for i in sorted(records)]}
    if others:
        context["other_entries"] = others
    if left_out:
        context["left_out"] = left_out
    return context


def describe_size(prompt, context):
    return {"characters": len(prompt), "tokens": len(prompt) // 4, "large": len(prompt) > LARGE,
            "records": len(context["records"]), "in_full": len(context["entries"]),
            "by_name": sum(len(v) for v in context.get("other_entries", {}).values()),
            "left_out": sum(x["older_records"] for x in context.get("left_out", ()))}


def _mentioned(world, source):
    words = re.findall(r"\w+", fold(source))
    present, text = set(words), f" {' '.join(words)} "
    names = {e["id"]: [re.findall(r"\w+", fold(n)) for n in (e["name"], *e["aliases"])] for e in world["entries"]}
    owners = {}
    for i, lists in names.items():
        for w in {w for name in lists for w in name}:
            owners.setdefault(w, set()).add(i)
    found = set()
    for e in world["entries"]:
        lists = [n for n in names[e["id"]] if n]
        if (any(f" {' '.join(n)} " in text for n in lists)
                # One word of a name is enough if few entries share it: "Halloran", but not "captain".
                or any(len(w) > 3 and w in present and len(owners[w]) <= 3 for n in lists for w in n)):
            found.add(e["id"])
    return found


def _most_useful(records, relevant, limit):
    """Newest first: reveals, ties among those present and the latest under each label, then the rest."""
    newest = sorted(records, key=lambda a: (-a["known_from"], -a["id"]))
    labels, first, rest = set(), [], []
    for a in newest:
        between = a["object"] and {a["subject"], a["object"]} <= relevant
        label = (a["kind"], fold(a["predicate"]))
        (first if between or a["kind"] == "identity" or (a["kind"] == "fact" and label not in labels) else rest).append(a)
        labels.add(label)
    return (first + rest)[:limit]


def _record(a):
    record = {"record": a["id"], "type": a["kind"], "entry": a["subject_id"], "chapter": a["known_from"],
              "basis": a["basis"]}
    if a["predicate"]:
        record["label"] = a["predicate"]
    if a["object_id"]:
        record["other"] = a["object_id"]
    if a["value"]:
        record["text"] = a["value"]
    return record
