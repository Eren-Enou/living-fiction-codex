"""A deterministic "previously on" built from a projection."""

from collections import Counter

MECHANICS = ("power", "species", "term", "item")
# A refresher is read in a minute or two. What is left out is counted, and is a click away.
PER_CHAPTER, LISTED = 6, 10


def refresher(world, window=None, cast_size=8):
    chapter = world["chapter"]
    # A quarter of the story so far, but never a trivial or unreadable amount.
    window = window or min(max(chapter // 4, 3), 15)
    since = max(chapter - window + 1, 0)
    entries = {e["id"]: e for e in world["entries"]}

    def recent(record):
        return record["known_from"] >= since

    weight = Counter()
    for entry in entries.values():
        for a in entry["history"]:
            if a["basis"] != "theory":
                weight[entry["id"]] += 4 if recent(a) else 1
    ranked = sorted(entries.values(), key=lambda e: (-weight[e["id"]], e["name"].casefold()))

    cast = [e["id"] for e in ranked if e["kind"] == "character"][:cast_size]

    developments = {}
    seen = set()
    for entry in ranked:
        for a in entry["history"]:
            if a["id"] in seen or a["basis"] == "theory" or not recent(a):
                continue
            seen.add(a["id"])
            # A first name only announces an entry; events are developments in themselves.
            introduction = a["kind"] == "name" and a["known_from"] == entry["introduced_in"]
            if introduction and entry["kind"] != "event":
                continue
            developments.setdefault(a["known_from"], []).append(a)

    mysteries = [e["id"] for e in ranked if e["kind"] == "mystery" and not e["resolved"]]
    return {
        "chapter": chapter,
        "since": since,
        "characters": cast,
        "new_entries": [e["id"] for e in ranked if e["introduced_in"] >= since
                        and e["kind"] != "event"],
        "developments": [
            {"chapter": n, "more": max(len(developments[n]) - PER_CHAPTER, 0),
             "records": sorted(sorted(developments[n], key=_turn)[:PER_CHAPTER], key=lambda a: a["id"])}
            for n in sorted(developments, reverse=True)],
        "relationships": [a for a in world["relationships"]
                          if a["subject"] in cast or a["object"] in cast][-LISTED:],
        "mysteries": mysteries[:LISTED],
        "more_mysteries": max(len(mysteries) - LISTED, 0),
        "mechanics": [e["id"] for e in ranked if e["kind"] in MECHANICS][:LISTED],
        "theories": [a for a in world["theories"] if a["state"] == "current"][-LISTED:],
        "notes": world["notes"][::-1][:5],
    }


def _turn(a):
    """Turning points first; otherwise the order given, which starts with the most active entries."""
    return not (a["supersedes"] or a["kind"] == "identity")
