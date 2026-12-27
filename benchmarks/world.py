"""A large synthetic world: 500 chapters, 500 entries, 10,000 records. The same every time.

Rows are inserted directly, because going through authoring.py would take minutes. The schema's own
constraints still apply.
"""

import hashlib
import json
import random
from contextlib import closing

from codex.db import connect

CHAPTERS, ENTITIES, ASSERTIONS = 500, 500, 10_000
REVEALS, BATCHES, WAITING = 12, 80, 15
KINDS = ("character",) * 9 + ("faction", "location", "location", "power", "item", "event", "term",
                              "species", "mystery")
FIRST = "Bram Cale Dessa Edrin Fenna Garrow Hesk Imre Jorun Kesta Lorne Maro Nerys Orla Pell Quill".split()
LAST = "Ashdown Brill Corvane Dray Ember Fallow Greaves Holt Ives Jessop Kell Lark Marrow Nettle Oake".split()
WORDS = ("the lamp guttered while rain crossed the yard and nobody spoke of the bridge or the debt that "
         "held them there until morning came grey over the salt roofs and a bell began to count").split()
LABELS = ("occupation", "goal", "status", "ability", "origin", "rank", "secret", "injury")
TIES = ("ally of", "enemy of", "member of", "mentor of", "owes", "located in", "guards")


def prose(rng, words):
    return " ".join(rng.choice(WORDS) for _ in range(words)).capitalize() + "."


def build(path, body_words=1500, title="The Long Benchmark"):
    """Insert the world into a migrated database and return its fiction id."""
    rng = random.Random(7)
    with closing(connect(path)) as conn, conn:
        fiction = conn.execute(
            "INSERT INTO fictions (title, author, status, current_chapter) VALUES (?, 'Synthetic', 'reading', ?)",
            (title, CHAPTERS)).lastrowid
        conn.execute("INSERT INTO reading_sessions (fiction_id, from_chapter, to_chapter) VALUES (?, 0, ?)",
                     (fiction, CHAPTERS))
        entity = conn.execute("SELECT coalesce(max(id), 0) FROM entities").fetchone()[0]
        record = conn.execute("SELECT coalesce(max(id), 0) FROM assertions").fetchone()[0]

        introduced, names = {}, {}
        for i in range(ENTITIES):
            entity += 1
            introduced[entity] = 1 + i * (CHAPTERS - 20) // ENTITIES
            names[entity] = f"{FIRST[i % 16]} {LAST[i // 16 % 15]}" + (f" {i // 240 + 1}" if i >= 240 else "")
        ids = list(introduced)
        kinds = {e: KINDS[i % len(KINDS)] for i, e in enumerate(ids)}

        bodies = {n: prose(rng, body_words) for n in range(1, CHAPTERS + 1)}
        for e in ids:  # So requests have entries to find.
            for n in {introduced[e], *(rng.randint(introduced[e], CHAPTERS) for _ in range(4))}:
                bodies[n] += f" {names[e]} was there."
        conn.executemany(
            "INSERT INTO chapters (fiction_id, number, title, body, processed_at) VALUES (?, ?, ?, ?, ?)",
            [(fiction, n, f"Chapter of {LAST[n % 15]}", bodies[n], "2026-01-01" if n <= 400 else None)
             for n in bodies])
        conn.executemany("INSERT INTO entities (id, fiction_id, kind, introduced_in) VALUES (?, ?, ?, ?)",
                         [(e, fiction, kinds[e], introduced[e]) for e in ids])

        rows, links, replaceable = [], [], []

        def add(kind, subject, known, predicate="", value="", other=None, basis="narrative"):
            nonlocal record
            record += 1
            rows.append((record, fiction, kind, subject, predicate, value, other, known, basis,
                         "verified" if basis == "narrative" and record % 3 else "unverified",
                         ("reader", "ai")[record % 2]))
            return record

        for e in ids:
            add("name", e, introduced[e], "primary", names[e])
        for i in range(REVEALS):
            disguise, person = ids[40 + i * 30], ids[i * 9]
            add("identity", disguise, 150 + i * 25, other=person)
        while len(rows) < ASSERTIONS:
            e = rng.choice(ids)
            known = rng.randint(introduced[e], CHAPTERS)
            roll = rng.random()
            if roll < 0.05:
                add("name", e, known, "alias", f"The {rng.choice(LAST)} {rng.choice(WORDS)}")
            elif roll < 0.30:
                other = rng.choice(ids)
                if other != e:
                    a = add("relationship", e, max(known, introduced[other]), rng.choice(TIES), other=other)
                    replaceable.append((a, rows[-1][7]))
            else:
                basis = "theory" if roll < 0.34 else "interpretation" if roll < 0.40 else "narrative"
                a = add("fact", e, known, rng.choice(LABELS), prose(rng, 12), basis=basis)
                if basis == "narrative":
                    if replaceable and rng.random() < 0.15:
                        old, when = rng.choice(replaceable[-300:])
                        if when <= known:
                            links.append((fiction, a, old, rng.choice(("changed", "changed", "corrected",
                                                                       "conflicts"))))
                    replaceable.append((a, known))
        conn.executemany(
            """INSERT INTO assertions (id, fiction_id, kind, subject_id, predicate, value, object_id,
                                       known_from, basis, status, origin) VALUES (?,?,?,?,?,?,?,?,?,?,?)""", rows)
        conn.executemany("INSERT OR IGNORE INTO assertion_links VALUES (?, ?, ?, ?)", links)
        conn.executemany("INSERT INTO notes (fiction_id, entity_id, chapter, body) VALUES (?, ?, ?, ?)",
                         [(fiction, None if n % 3 else ids[n // 5], n, prose(rng, 25))
                          for n in range(5, CHAPTERS + 1, 5)])

        for b in range(BATCHES):
            chapter = CHAPTERS - b * 5
            met = [e for e in ids if introduced[e] <= chapter]
            proposals = [("new", "entity", {"known_from": chapter, "quote": "", "kind": "character",
                                            "name": f"Newcomer {b}", "description": "", "existing": None})]
            proposals += [(f"f{i}", "fact", {
                "known_from": chapter, "quote": "", "subject": {"id": rng.choice(met)}, "predicate": "sighting",
                "value": prose(rng, 10), "basis": "narrative", "links": []}) for i in range(9)]
            batch = conn.execute(
                """INSERT INTO batches (fiction_id, chapter, extractor, origin, format_version, fingerprint)
                   VALUES (?, ?, 'benchmark', 'ai', 1, ?)""",
                (fiction, chapter, hashlib.sha256(json.dumps(proposals).encode()).hexdigest())).lastrowid
            conn.executemany(
                "INSERT INTO proposals (fiction_id, batch_id, key, kind, data, state) VALUES (?, ?, ?, ?, ?, ?)",
                [(fiction, batch, k, kind, json.dumps(data), "pending" if b < WAITING else "rejected")
                 for k, kind, data in proposals])
    return fiction
