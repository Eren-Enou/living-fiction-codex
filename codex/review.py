"""Judge proposals against what the reader knows. Pure: works on projections and plain data.

A proposal is checked against the world *as of its own chapter*, so its references can only mean what
they meant then. Possible duplicates are also looked for in the later view the reader has open.
"""

from difflib import SequenceMatcher

from .knowledge import can_supersede
from .search import fold


class Index:
    """Lookups over one projection. Ids are the original entity ids, which merges do not change."""

    def __init__(self, world):
        self.own = world["own_names"]
        self.kept = {d["id"]: d["entry_id"] for d in world["duplicates"]}
        self.names, self.introduced, self.records, self.root = {}, {}, {}, {}
        for e in world["entries"]:
            for i in (e["id"], *e["merged_ids"]):
                self.root[i] = e["id"]
            for a in e["history"]:
                self.records[a["id"]] = a
                if a["kind"] == "name":
                    i = a["subject_id"]
                    self.names.setdefault(fold(a["value"]), set()).add(i)
                    self.introduced[i] = min(self.introduced.get(i, a["known_from"]), a["known_from"])

    def follow(self, data):
        """Point references at the entry that was kept, if theirs has been merged as a duplicate."""
        for field in ("subject", "object"):
            if (ref := data.get(field)) and ref.get("id") in self.kept:
                data[field] = {"id": self.kept[ref["id"]]}
        if data.get("existing") in self.kept:
            data["existing"] = self.kept[data["existing"]]

    def lookup(self, name):
        """The one entity this name means, or None if it is unknown or ambiguous."""
        name = fold(name)
        for ids in ({i for i, own in self.own.items() if fold(own) == name}, self.names.get(name, set())):
            if len(ids) == 1:
                return next(iter(ids))
        return None


def resolve(records, index):
    """Settle references written as text, in place. Returns errors for ones that cannot exist."""
    errors = []
    keys = {r["key"]: r for r in records}
    entities = {r["key"] for r in records if r["kind"] == "entity"}
    new_names = {}
    for r in records:
        if r["kind"] == "entity":
            new_names.setdefault(fold(r["data"]["name"]), []).append(r["key"])
    for r in records:
        index.follow(r["data"])
        for field in ("subject", "object"):
            ref = r["data"].get(field)
            if ref and "id" in ref and ref["id"] not in index.introduced:
                errors.append(f"{r['where']} refers to entry {ref['id']}, which is not known at this chapter.")
            elif ref and "name" in ref:
                name = ref["name"]
                existing, new = index.lookup(name), new_names.get(fold(name), [])
                if name in entities:
                    r["data"][field] = {"key": name}
                elif existing is not None and not new:
                    r["data"][field] = {"id": existing}
                elif len(new) == 1 and fold(name) not in index.names:
                    r["data"][field] = {"key": new[0]}
                # Otherwise it stays a name, and the reader settles it during review.
        for link in r["data"].get("links", ()):
            if "record" in link and link["record"] not in index.records:
                errors.append(f"{r['where']} refers to record {link['record']}, which is not known at this chapter.")
            elif "key" in link and (link["key"] not in keys or link["key"] == r["key"]
                                    or keys[link["key"]]["kind"] == "entity"):
                errors.append(f"{r['where']} refers to a record “{link['key'][:60]}” that is not in this response.")
    return errors


def check(proposals, index, later):
    """Add to each proposal: problems (block acceptance), warnings (need a decision), needs, ready.

    `index` is the world at the batch's chapter, `later` the world as the reader is viewing it.
    Each proposal carries `made`, the entity or assertion id it created, if it was accepted.
    """
    by_key = {p["key"]: p for p in proposals}
    for p in proposals:
        index.follow(p["data"])
        if p["kind"] == "entity":
            p["made"] = index.kept.get(p["made"], p["made"])
        p.update(problems=[], warnings=[], needs=[], duplicates=[], ready=False)
        if p["state"] == "pending":
            (_check_entity if p["kind"] == "entity" else _check_record)(p, proposals, by_key, index, later)

    pending = [p for p in proposals if p["state"] == "pending"]
    ready = {p["id"] for p in pending if not p["problems"] and not p["warnings"]}
    while True:
        blocked = {p["id"] for p in pending if p["id"] in ready and not set(p["needs"]) <= ready}
        if not blocked:
            break
        ready -= blocked
    for p in pending:
        p["ready"] = p["id"] in ready
    return proposals


def _check_entity(p, proposals, _by_key, index, later):
    data = p["data"]
    if data["existing"] is not None:
        if data["existing"] not in index.introduced:
            p["problems"].append("The existing entry you chose is not known at this chapter.")
        elif data["known_from"] < index.introduced[data["existing"]]:
            p["problems"].append(_too_early(index.introduced[data["existing"]]))
        return
    for i, reason in _similar(data["name"], later):
        p["duplicates"].append({"id": i, "introduced_in": later.introduced[i],
                                "usable": i in index.introduced and index.introduced[i] <= data["known_from"]})
        p["warnings"].append(f"{later.own.get(i, 'An entry')} is already in the codex {reason}.")
    if any(o["kind"] == "entity" and o["id"] != p["id"] and o["state"] in ("pending", "accepted")
           and fold(o["data"]["name"]) == fold(data["name"]) for o in proposals):
        p["warnings"].append("Another proposal from this chapter has the same name.")


def _similar(name, index):
    """Entities with a matching name, at most one per entry, as [(id, reason)]."""
    found = {}
    for i in sorted(index.names.get(fold(name), ())):
        found.setdefault(index.root[i], (i, "with the same name"))
    words = set(fold(name).split()) - {"the", "a", "of"}
    for other, ids in index.names.items():
        theirs = set(other.split()) - {"the", "a", "of"}
        close = words and theirs and (words <= theirs or theirs <= words)
        if close or SequenceMatcher(None, fold(name), other).ratio() >= 0.86:
            for i in sorted(ids):
                found.setdefault(index.root[i], (i, "with a similar name"))
    return sorted(found.values())[:5]


def _check_record(p, proposals, by_key, index, later):
    data = p["data"]
    ends = [_end(p, data[f], by_key, index) for f in ("subject", "object") if f in data]
    if len(ends) == 2 and ends[0] == ends[1] and ends[0] is not None:
        p["problems"].append("Both sides are the same entry.")
    for link in data.get("links", ()):
        _check_link(p, link, by_key, index)
    if None not in ends and not p["problems"] and _known(p, ends, later):
        p["warnings"].append("The codex already has this record.")


def _end(p, ref, by_key, index):
    """Check one reference. Returns something comparable for the entry it means, or None."""
    chapter = p["data"]["known_from"]
    if "name" in ref:
        p["problems"].append(f"Choose which entry “{ref['name']}” means.")
        return None
    entity = ref.get("id")
    if "key" in ref:
        source = by_key.get(ref["key"])
        if source is None or source["kind"] != "entity":
            p["problems"].append("Choose an entry. The one this referred to is not in this batch.")
            return None
        name = source["data"]["name"]
        if source["state"] in ("rejected", "reversed"):
            p["problems"].append(f"{name} was not accepted. Choose another entry, or reject this too.")
            return None
        if source["state"] == "pending":
            p["needs"].append(source["id"])
            if chapter < source["data"]["known_from"]:
                p["problems"].append(_too_early(source["data"]["known_from"]))
            existing = source["data"]["existing"]
            return existing if existing is not None else ("new", ref["key"])
        entity = source["made"]
    if entity not in index.introduced:
        p["problems"].append("The entry this refers to is no longer in the codex at this chapter.")
        return None
    if chapter < index.introduced[entity]:
        p["problems"].append(_too_early(index.introduced[entity]))
    return entity


def _check_link(p, link, by_key, index):
    target, needs = None, None
    if "key" in link:
        source = by_key.get(link["key"])
        if source is None or source["id"] == p["id"] or source["kind"] == "entity":
            p["problems"].append("The record this replaces is not in this batch. Edit it to remove the link.")
            return
        if source["state"] in ("rejected", "reversed"):
            p["problems"].append("The record this replaces was not accepted. Edit it to remove the link.")
            return
        if source["state"] == "pending":
            needs = source["id"]
            target = {"basis": "narrative", "status": "unverified", **source["data"]}
        else:
            target = index.records.get(source["made"])
    else:
        target = index.records.get(link["record"])
    if target is None:
        p["problems"].append("The record this replaces is no longer in the codex. Edit it to remove the link.")
        return
    if needs:
        p["needs"].append(needs)
    if link["mode"] == "conflicts":
        return
    if not can_supersede(p["data"].get("basis", "narrative"), target["basis"]):
        p["problems"].append("A theory or interpretation cannot replace what the text states. "
                             "Mark them as conflicting instead.")
    if target["known_from"] > p["data"]["known_from"]:
        p["problems"].append("This is dated before the record it replaces.")
    if target["status"] == "verified":
        p["warnings"].append("This replaces a record you verified.")


def _known(p, ends, index):
    data = p["data"]
    if any(not isinstance(e, int) for e in ends):
        return False
    roots = [index.root.get(e) for e in ends]
    for a in index.records.values():
        if a["kind"] != p["kind"] or a["subject"] != roots[0]:
            continue
        if a["object_id"] and a["object"] != roots[1]:
            continue
        if fold(a["value"]) == fold(data.get("value", "")) and (
                a["kind"] == "name" or fold(a["predicate"]) == fold(data.get("predicate", ""))):
            return True
    return False


def _too_early(chapter):
    return (f"That entry is introduced in chapter {chapter}, later than this. Change where it is "
            "introduced, or change this date.")
