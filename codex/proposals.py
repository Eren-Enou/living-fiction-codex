"""The review queue: import, edit, accept, reject, reverse.

Lifecycle: pending -> accepted | rejected; accepted -> reversed; rejected | reversed -> pending.
Nothing here is knowledge until `accept` creates ordinary records through authoring.py.
Callers own the transaction; an exception must roll it back.
"""

import hashlib
import json

from . import authoring
from .db import Invalid, NotFound
from .extraction import format as fmt
from .gate import open_gate
from .knowledge import load
from .library import get_fiction
from .review import Index, check, resolve


# Reading, through the gate

def load_queue(path, fiction_id, chapter=None, batch_id=None, world=None):
    """A summary of every batch visible at this chapter, and one batch in full.

    That is the one asked for, or else the earliest with something to decide: chapters build on each other.
    """
    world = world or load(path, fiction_id, chapter)
    with open_gate(path, fiction_id, world["chapter"]) as (conn, chapter):
        batches = [dict(r) for r in conn.execute(
            "SELECT id, chapter, extractor, origin, created_at FROM visible_batches ORDER BY chapter, id")]
        counts = {}
        for r in conn.execute("SELECT batch_id, state, count(*) AS n FROM visible_proposals GROUP BY 1, 2"):
            counts.setdefault(r["batch_id"], {})[r["state"]] = r["n"]
        for b in batches:
            b["counts"] = counts.get(b["id"], {})
        if batch_id is None:
            batch_id = next((b["id"] for b in batches if "pending" in b["counts"]), None)
        chosen = next((dict(b) for b in batches if b["id"] == batch_id), None)
        if chosen:
            chosen["proposals"] = _proposals(conn, batch_id)
    linked = {}
    if chosen:
        check(chosen["proposals"], Index(load(path, fiction_id, chosen["chapter"])), Index(world))
        wanted = {link["record"] for p in chosen["proposals"] for link in p["data"].get("links", ())
                  if "record" in link}
        linked = {a["id"]: a for e in world["entries"] for a in e["history"] if a["id"] in wanted}
    return {"fiction_id": fiction_id, "chapter": chapter, "batches": batches, "batch": chosen,
            "linked": linked}


def _proposals(conn, batch_id):
    made = {}
    for r in conn.execute("SELECT r.* FROM visible_results r JOIN visible_proposals p ON p.id = r.proposal_id"
                          " WHERE p.batch_id = ? ORDER BY r.entity_id IS NULL, r.id", (batch_id,)):
        made.setdefault(r["proposal_id"], r["entity_id"] or r["assertion_id"])
    proposals = []
    for r in conn.execute("SELECT * FROM visible_proposals WHERE batch_id = ? ORDER BY id", (batch_id,)):
        p = {**dict(r), "data": json.loads(r["data"]), "made": made.get(r["id"])}
        if p["kind"] == "entity" and p["data"]["existing"] is not None:
            p["made"] = p["data"]["existing"]
        proposals.append(p)
    return proposals


def processing(path, fiction_id, chapter=None):
    """How far each visible chapter's knowledge has got. Separate from reading progress.

    review: proposals are waiting. done: all decided, or marked by the reader. failed: the last
    extraction did not work. waiting: has text or notes to extract from. empty: has neither.
    """
    with open_gate(path, fiction_id, chapter) as (conn, _):
        rows = conn.execute("SELECT number, processed_at, processing_error, body <> '' AS has_text"
                            " FROM visible_chapters").fetchall()
        written = {r[0] for r in conn.execute(
            "SELECT chapter FROM visible_notes UNION SELECT chapter FROM visible_checkpoints WHERE recap <> ''")}
        batches = {r["chapter"]: r["pending"] for r in conn.execute(
            """SELECT b.chapter, total(p.state = 'pending') AS pending
               FROM visible_batches b LEFT JOIN visible_proposals p ON p.batch_id = b.id GROUP BY 1""")}
    states = {r["number"]: "review" if batches.get(r["number"]) else
              "done" if r["processed_at"] or r["number"] in batches else
              "failed" if r["processing_error"] else
              "waiting" if r["has_text"] or r["number"] in written else "empty" for r in rows}
    return {"chapters": states, "to_review": int(sum(batches.values()))}


# Importing

def prepare(path, fiction, chapter, response):
    """Validate a response without saving it."""
    records, ignored = fmt.parse(response, fiction["title"], chapter)
    world = load(path, fiction["id"], chapter)
    # Hashed before names are resolved, so the same response matches after the codex has grown.
    fingerprint = hashlib.sha256(json.dumps(
        [[r["key"], r["kind"], r["data"]] for r in records], sort_keys=True).encode()).hexdigest()
    if errors := resolve(records, Index(world)):
        raise Invalid("The response refers to things that are not known at this chapter. "
                      "Nothing was imported.", errors[:50])
    return records, ignored, fingerprint


def preview(path, fiction, chapter, response):
    """What an import would add to the queue, checked but not saved."""
    records, ignored, fingerprint = prepare(path, fiction, chapter, response)
    proposals = [{"id": -i, "key": r["key"], "kind": r["kind"], "data": r["data"], "state": "pending",
                  "made": None} for i, r in enumerate(records, 1)]
    check(proposals, Index(load(path, fiction["id"], chapter)), Index(load(path, fiction["id"])))
    with open_gate(path, fiction["id"]) as (conn, _):
        same = conn.execute("SELECT id FROM visible_batches WHERE chapter = ? AND fingerprint = ?",
                            (chapter, fingerprint)).fetchone()
    return {"fiction_id": fiction["id"], "chapter": chapter, "proposals": proposals,
            "ignored": ignored, "already_imported": same is not None}


def import_response(conn, path, fiction_id, chapter, response, extractor, origin):
    """Queue a response for review. Returns (batch id, whether it is new)."""
    _begin(conn)
    fiction = get_fiction(conn, fiction_id)
    records, _, fingerprint = prepare(path, fiction, chapter, response)
    same = conn.execute("SELECT id FROM batches WHERE fiction_id = ? AND chapter = ? AND fingerprint = ?",
                        (fiction_id, chapter, fingerprint)).fetchone()
    set_error(conn, fiction_id, chapter, "")
    if same:
        return same["id"], False
    batch_id = conn.execute(
        """INSERT INTO batches (fiction_id, chapter, extractor, origin, format_version, fingerprint)
           VALUES (?, ?, ?, ?, ?, ?)""",
        (fiction_id, chapter, extractor, origin, fmt.VERSION, fingerprint)).lastrowid
    conn.executemany(
        "INSERT INTO proposals (fiction_id, batch_id, key, kind, data) VALUES (?, ?, ?, ?, ?)",
        [(fiction_id, batch_id, r["key"], r["kind"], json.dumps(r["data"], ensure_ascii=False))
         for r in records])
    return batch_id, True


def set_error(conn, fiction_id, chapter, message):
    authoring.ensure_chapter(conn, fiction_id, chapter)
    conn.execute("UPDATE chapters SET processing_error = ? WHERE fiction_id = ? AND number = ?",
                 (message, fiction_id, chapter))


# Deciding

def edit(conn, path, fiction_id, proposal_id, changes):
    _begin(conn)
    p = _select(conn, fiction_id, [proposal_id], ("pending",), "edited")[0]
    if not isinstance(changes, dict):
        raise Invalid("The edit must be a JSON object.")
    data = fmt.clean(p["kind"], {**json.loads(p["data"]), **changes}, p["chapter"])
    # Other worlds and unread chapters are equally unknown here, so the message cannot tell them apart.
    index = Index(load(path, fiction_id))
    index.follow(data)
    entries = [ref["id"] for ref in (data.get("subject"), data.get("object")) if ref and "id" in ref]
    entries += [data["existing"]] if data.get("existing") is not None else []
    records = [link["record"] for link in data.get("links", ()) if "record" in link]
    if not set(entries) <= set(index.introduced) or not set(records) <= set(index.records):
        raise Invalid("Choose something you have already met in this fiction.")
    conn.execute("UPDATE proposals SET data = ? WHERE id = ?",
                 (json.dumps(data, ensure_ascii=False), proposal_id))


def reject(conn, fiction_id, ids):
    _begin(conn)
    _set_state(conn, _select(conn, fiction_id, ids, ("pending",), "rejected"), "rejected")


def reopen(conn, fiction_id, ids):
    _begin(conn)
    _set_state(conn, _select(conn, fiction_id, ids, ("rejected", "reversed"), "reconsidered"), "pending")


def accept(conn, path, fiction_id, ids):
    """Create knowledge from proposals, all of them or none."""
    _begin(conn)  # Holding the write lock, so what the gate reads below cannot change under us.
    chosen = _select(conn, fiction_id, ids, ("pending",), "accepted")
    if len({p["batch_id"] for p in chosen}) > 1:
        raise Invalid("Accept proposals from one batch at a time.")
    batch_id, chapter = chosen[0]["batch_id"], chosen[0]["chapter"]
    with open_gate(path, fiction_id) as (gate, _):
        origin = gate.execute("SELECT origin FROM visible_batches WHERE id = ?", (batch_id,)).fetchone()[0]
        proposals = _proposals(gate, batch_id)
    index = Index(load(path, fiction_id, chapter))
    check(proposals, index, index)
    ids = set(ids)
    selected = [p for p in proposals if p["id"] in ids]

    title = {p["id"]: _title(p) for p in proposals}
    errors = [f"{title[p['id']]}: {problem}" for p in selected for problem in p["problems"]]
    errors += [f"{title[p['id']]} depends on {title[n]}. Accept that too."
               for p in selected for n in p["needs"] if n not in ids]
    if errors:
        raise Invalid("Nothing was accepted.", errors)

    entities = {p["key"]: p["made"] for p in proposals if p["kind"] == "entity" and p["state"] == "accepted"}
    assertions = {p["key"]: p["made"] for p in proposals if p["kind"] != "entity" and p["state"] == "accepted"}
    try:
        for p in sorted(selected, key=lambda p: p["kind"] != "entity"):  # Entities first; stable.
            if p["kind"] == "entity":
                entities[p["key"]] = _accept_entity(conn, fiction_id, origin, p, index)
            else:
                assertions[p["key"]] = _accept_record(conn, fiction_id, origin, p, entities)
        for p in selected:
            for link in p["data"].get("links", ()):
                target = link["record"] if "record" in link else assertions[link["key"]]
                authoring.link_assertions(conn, fiction_id, assertions[p["key"]],
                                          {"target_id": target, "mode": link["mode"]})
    except Invalid as problem:
        raise Invalid("Nothing was accepted.", [str(problem)]) from problem
    _set_state(conn, selected, "accepted")


def _accept_entity(conn, fiction_id, origin, p, index):
    data = p["data"]
    shared = {"origin": origin, "source_note": data["quote"], "status": "unverified"}
    if data["existing"] is None:
        entity_id = authoring.create_entry(conn, fiction_id, {
            **shared, "kind": data["kind"], "name": data["name"], "introduced_in": data["known_from"],
            "summary": data["description"]})
        _record(conn, fiction_id, p["id"], entity_id=entity_id)
        for row in conn.execute("SELECT id FROM assertions WHERE subject_id = ? ORDER BY id",
                                (entity_id,)).fetchall():
            _record(conn, fiction_id, p["id"], assertion_id=row["id"])
        return entity_id

    # The reader says this is someone they already know: keep only what is new about them.
    entity_id = data["existing"]
    known = [a for a in index.records.values() if a["subject"] == index.root[entity_id]]
    additions = []
    if data["name"].casefold() not in {a["value"].casefold() for a in known if a["kind"] == "name"}:
        additions.append({"kind": "name", "predicate": "alias", "value": data["name"]})
    if data["description"] and data["description"] not in {a["value"] for a in known if a["kind"] == "fact"}:
        additions.append({"kind": "fact", "predicate": "description", "value": data["description"]})
    for addition in additions:
        _record(conn, fiction_id, p["id"], assertion_id=authoring.add_assertion(conn, fiction_id, {
            **shared, **addition, "subject_id": entity_id, "known_from": data["known_from"]}))
    return entity_id


def _accept_record(conn, fiction_id, origin, p, entities):
    data = p["data"]

    def entity(ref):
        return ref["id"] if "id" in ref else entities[ref["key"]]

    assertion_id = authoring.add_assertion(conn, fiction_id, {
        "kind": p["kind"], "subject_id": entity(data["subject"]), "known_from": data["known_from"],
        "object_id": entity(data["object"]) if "object" in data else None,
        "predicate": data.get("predicate", ""), "value": data.get("value", ""),
        "basis": data.get("basis", "narrative"), "source_note": data["quote"],
        "origin": origin, "status": "unverified"})  # Only the reader can verify.
    _record(conn, fiction_id, p["id"], assertion_id=assertion_id)
    return assertion_id


# Reversing

def reverse(conn, fiction_id, batch_id):
    """Remove what a batch added, except what the reader has since edited or built on.

    Records are soft-deleted. Nothing that existed before the batch is touched: records it had replaced
    become current again because the replacement is gone.
    """
    _begin(conn)
    progress = get_fiction(conn, fiction_id)["current_chapter"]
    batch = conn.execute("SELECT id FROM batches WHERE fiction_id = ? AND id = ? AND chapter <= ?",
                         (fiction_id, batch_id, progress)).fetchone()
    if batch is None:
        raise NotFound("That batch does not exist in this fiction.")
    results = [dict(r) for r in conn.execute(
        """SELECT r.* FROM proposal_results r JOIN proposals p ON p.id = r.proposal_id
           WHERE p.batch_id = ? AND p.state = 'accepted'""", (batch_id,))]
    accepted = [r["id"] for r in conn.execute(
        "SELECT id FROM proposals WHERE batch_id = ? AND state = 'accepted'", (batch_id,))]
    if not accepted:
        raise Invalid("Nothing from this batch is in the codex.")

    def live(table, record_id):
        return conn.execute(f"SELECT 1 FROM {table} WHERE id = ? AND deleted_at IS NULL",
                            (record_id,)).fetchone()

    entities = {r["entity_id"] for r in results if r["entity_id"] and live("entities", r["entity_id"])}
    assertions = {r["assertion_id"] for r in results if r["assertion_id"]
                  and live("assertions", r["assertion_id"])
                  and _snapshot(conn, r["assertion_id"]) == r["snapshot"]}
    own = {}  # entity -> the name and description created with it
    creator = {r["proposal_id"]: r["entity_id"] for r in results if r["entity_id"]}
    for r in results:
        if r["assertion_id"] and r["proposal_id"] in creator:
            own.setdefault(creator[r["proposal_id"]], set()).add(r["assertion_id"])

    while True:
        kept = {a for a in assertions if any(
            row["source_id"] not in assertions for row in conn.execute(
                """SELECT l.source_id FROM assertion_links l JOIN assertions s ON s.id = l.source_id
                   WHERE l.target_id = ? AND l.mode <> 'conflicts' AND s.deleted_at IS NULL""", (a,)))}
        relied_on = {e for e in entities if any(
            row["id"] not in assertions - kept for row in conn.execute(
                "SELECT id FROM assertions WHERE deleted_at IS NULL AND ? IN (subject_id, object_id)", (e,)))
            or conn.execute("SELECT 1 FROM notes WHERE entity_id = ? AND deleted_at IS NULL", (e,)).fetchone()
            or conn.execute("SELECT 1 FROM entities WHERE same_as = ? AND deleted_at IS NULL", (e,)).fetchone()}
        for e in relied_on:
            kept |= own.get(e, set()) & assertions
        if not kept and not relied_on:
            break
        assertions -= kept
        entities -= relied_on

    for e in entities:
        authoring.set_deleted(conn, "entities", fiction_id, e, True)
    hidden = set().union(*(own.get(e, set()) for e in entities)) if entities else set()
    for a in assertions - hidden:  # An entry's own name goes with the entry.
        authoring.set_deleted(conn, "assertions", fiction_id, a, True)

    remaining = {r["proposal_id"] for r in results if
                 (r["entity_id"] and r["entity_id"] not in entities and live("entities", r["entity_id"]))
                 or (r["assertion_id"] and r["assertion_id"] not in assertions
                     and live("assertions", r["assertion_id"]))}
    undone = [i for i in accepted if i not in remaining]
    conn.executemany("DELETE FROM proposal_results WHERE proposal_id = ?", [(i,) for i in undone])
    conn.executemany("UPDATE proposals SET state = 'reversed', decided_at = datetime('now') WHERE id = ?",
                     [(i,) for i in undone])


# Helpers

def _begin(conn):
    if not conn.in_transaction:
        conn.execute("BEGIN IMMEDIATE")


def _select(conn, fiction_id, ids, states, verb):
    """Proposals by id, limited to this fiction and to chapters the reader has reached."""
    if not isinstance(ids, list) or not ids or any(isinstance(i, bool) or not isinstance(i, int) for i in ids):
        raise Invalid("Choose at least one proposal.")
    progress = get_fiction(conn, fiction_id)["current_chapter"]
    rows = []
    for i in dict.fromkeys(ids):
        row = conn.execute(
            """SELECT p.*, b.chapter FROM proposals p JOIN batches b ON b.id = p.batch_id
               WHERE p.fiction_id = ? AND p.id = ? AND b.chapter <= ?""",
            (fiction_id, i, progress)).fetchone()
        if row is None:
            raise NotFound("That proposal does not exist in this fiction.")
        if row["state"] not in states:
            raise Invalid(f"That proposal is already {row['state']}, so it cannot be {verb}.")
        rows.append(row)
    return rows


def _set_state(conn, proposals, state):
    conn.executemany("UPDATE proposals SET state = ?, decided_at = datetime('now') WHERE id = ?",
                     [(state, p["id"]) for p in proposals])


def _snapshot(conn, assertion_id):
    return json.dumps(list(conn.execute(
        """SELECT subject_id, predicate, value, object_id, known_from, basis, status, source_note
           FROM assertions WHERE id = ?""", (assertion_id,)).fetchone()), ensure_ascii=False)


def _record(conn, fiction_id, proposal_id, entity_id=None, assertion_id=None):
    conn.execute(
        "INSERT INTO proposal_results (fiction_id, proposal_id, entity_id, assertion_id, snapshot)"
        " VALUES (?, ?, ?, ?, ?)",
        (fiction_id, proposal_id, entity_id, assertion_id,
         _snapshot(conn, assertion_id) if assertion_id else ""))


def _title(p):
    data = p["data"]
    if p["kind"] == "entity":
        return data["name"]
    return f"{data.get('predicate') or p['kind']}{': ' + data['value'][:60] if data.get('value') else ''}"
