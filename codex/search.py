"""Search over a projection, so results can only contain what the reader knows."""

import unicodedata


def fold(value):
    """Ignore case and accents."""
    if value.isascii():  # Almost all text, and many times faster.
        return value.lower()
    decomposed = unicodedata.normalize("NFKD", value.casefold())
    return "".join(c for c in decomposed if not unicodedata.combining(c))


def search(world, query, texts=None, limit=30):
    """Entries, chapters and notes containing every word of the query.

    `texts` comes from knowledge.chapter_texts at the same chapter.
    """
    words = fold(query).split()
    if not words:
        return []
    names = {e["id"]: e["name"] for e in world["entries"]}
    notes = {}
    for note in world["notes"]:
        notes.setdefault(note["entry"], []).append(("note", note["body"], note["chapter"]))

    results = []
    for entry in world["entries"]:
        records = [_record(a, names, world["own_names"]) for a in entry["history"]] + notes.get(entry["id"], [])
        title = fold(entry["name"])
        everything = " ".join([title] + [fold(f"{label} {body}") for label, body, _ in records])
        if not all(w in everything for w in words):
            continue
        if title.startswith(words[0]):
            rank = 0
        elif all(w in fold(" ".join([entry["name"], *entry["aliases"]])) for w in words):
            rank = 1
        else:
            rank = 2
        results.append((rank, title, {
            "type": "entry", "id": entry["id"], "name": entry["name"], "kind": entry["kind"],
            "matches": _matching(records, words),
        }))
    for c in world["chapters"]:
        body = (texts or {}).get(c["number"], "")
        text = fold(f"{c['title']} {body}")
        if all(w in text for w in words):
            results.append((3, f"{c['number']:09}", {
                "type": "chapter", "id": c["number"], "name": c["title"] or f"Chapter {c['number']}",
                "kind": "chapter", "matches": _matching([("text", body, c["number"])], words)}))
    for label, body, chapter in notes.get(None, []):
        if all(w in fold(body) for w in words):
            results.append((4, f"{chapter:09}", {
                "type": "note", "id": None, "name": f"Note at chapter {chapter}", "kind": "note",
                "matches": _matching([(label, body, chapter)], words)}))
    results.sort(key=lambda r: r[:2])
    return [r[2] for r in results[:limit]]


def _record(a, names, own_names):
    if a["object"]:
        if a["kind"] == "identity":
            body = f"{own_names.get(a['subject_id'])} is really {own_names.get(a['object_id'])}"
        else:
            body = f"{names[a['subject']]} {a['predicate']} {names[a['object']]}"
        return a["kind"], f"{body}: {a['value']}" if a["value"] else body, a["known_from"]
    return ("name" if a["kind"] == "name" else a["predicate"]), a["value"], a["known_from"]


def _matching(records, words):
    hits = []
    for label, body, chapter in records:
        folded = fold(f"{label} {body}")
        if any(w in folded for w in words):
            hits.append({"label": label, "text": _excerpt(body, words), "chapter": chapter})
    return hits[:4]


def _excerpt(body, words, width=160):
    if len(body) <= width:
        return body
    found = [i for i in (body.casefold().find(w) for w in words) if i >= 0]
    start = max(0, min(found, default=0) - width // 3)
    end = start + width
    return ("…" if start else "") + body[start:end].strip() + ("…" if end < len(body) else "")
