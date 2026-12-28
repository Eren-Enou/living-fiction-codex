"""The phone's story knowledge must match the desktop's, which is its specification.

Python builds worlds and records what the desktop shows at every chapter. tests/phone/parity.mjs then shows the
same exported files through the phone's code and compares.
"""

import copy
import json
import random
import shutil
import subprocess
import tempfile
import unittest
from pathlib import Path

from codex import authoring, library, maintenance, portable
from codex.db import Invalid
from codex.knowledge import load
from codex.refresher import refresher
from codex.search import search
from codex.sources.demo import load_demo
from codex.sources.salvage import load_salvage
from tests.support import WorldCase, find

NODE = shutil.which("node")
SCRIPT = Path(__file__).parent / "phone" / "parity.mjs"
WORDS = ("a", "corin", "heron", "is", "ledger", "sparrow", "note", "w1", "w2 w3", "ally", "zzz")
KINDS = ("character", "faction", "location", "term", "mystery", "event")


def marked(document):
    """Every text carries the chapter in which it is learned, so that a leak can be recognised anywhere."""
    document = copy.deepcopy(document)
    for table, field, chapter in (("assertions", "value", "known_from"), ("notes", "body", "chapter"),
                                  ("chapters", "title", "number"), ("checkpoints", "recap", "chapter")):
        for row in document["tables"].get(table, ()):
            row[field] = f"{row[field]} zq{row[chapter]}z"
    for row in document["tables"]["assertions"]:
        if row["kind"] in ("fact", "relationship") and row["predicate"].casefold() != "resolution":
            row["predicate"] += f" zq{row['known_from']}z"
    return document


@unittest.skipUnless(NODE, "node is not installed")
class PhoneCodex(WorldCase):
    script = SCRIPT

    def node(self, mode, data):
        with tempfile.TemporaryDirectory() as folder:
            file = Path(folder) / "data.json"
            file.write_text(json.dumps(data), encoding="utf-8")
            run = subprocess.run([NODE, str(self.script), mode, str(file)], capture_output=True, text=True, encoding="utf-8", timeout=60)
        self.assertEqual(run.returncode, 0, (run.stdout + run.stderr)[-3000:])
        return json.loads(run.stdout)

    def case(self, name, fiction):
        progress = library.get_fiction(self.conn, fiction)["current_chapter"]
        shown = []
        for n in range(progress + 1):
            world = self.at(n, fiction)
            shown.append({"world": world, "refresher": refresher(world),
                          "search": {w: [r for r in search(world, w, limit=10**6) if r["type"] == "entry"] for w in WORDS}})
        return {"name": name, "document": portable.export_everything(self.conn, fiction), "shown": shown}

    def demos(self):
        with self.conn:
            lantern = load_demo(self.conn)
            authoring.set_checkpoint(self.conn, lantern, {"chapter": 2, "recap": "So far."})
            extra = authoring.create_entry(self.conn, lantern, {"kind": "character", "name": "Corinn", "introduced_in": 3})
        with self.conn:
            maintenance.merge(self.conn, lantern, find(self.at(12, lantern), "Corin Halloran")["id"], extra)
        return {"lantern": lantern, "salvage": load_salvage(self.path, 4, 5)}

    def tangle(self, seed):
        """A random world full of reveals, corrections, duplicates and dates that do not line up."""
        rng, last = random.Random(seed), 14
        with self.conn:
            fiction = library.create_fiction(self.conn, {"title": f"Tangle {seed}", "current_chapter": last})
            for n in range(last + 1):
                self.conn.execute("INSERT OR IGNORE INTO chapters (fiction_id, number, title) VALUES (?, ?, ?)", (fiction, n, f"Part {n}"))

            def add(table, **row):
                row["fiction_id"] = fiction
                return self.conn.execute(f"INSERT INTO {table} ({', '.join(row)}) VALUES ({', '.join('?' * len(row))})", tuple(row.values())).lastrowid

            entities, records = [], []
            for i in range(14):
                met = rng.randint(0, last)
                entities.append(add("entities", kind=rng.choice(KINDS), introduced_in=met))
                records.append((add("assertions", kind="name", subject_id=entities[-1], predicate="primary", value=f"N{i} w{rng.randint(1, 4)}",
                                    known_from=met, status="verified"), "narrative"))
            for one, two in ((0, 1), (0, 2), (3, 4)):
                self.conn.execute("UPDATE entities SET same_as = ? WHERE id = ?", (entities[one], entities[two]))
            for _ in range(60):
                kind = rng.choice(("fact", "fact", "name", "relationship", "relationship", "identity"))
                basis = "narrative" if kind == "name" else rng.choice(("narrative", "narrative", "interpretation", "theory"))
                a, b = rng.sample(entities, 2)
                label = {"fact": rng.choice(("home", "Resolution", "description")), "name": rng.choice(("primary", "alias")), "relationship": rng.choice(("ally of", "hunts")), "identity": ""}[kind]
                records.append((add("assertions", kind=kind, subject_id=a, object_id=b if kind in ("relationship", "identity") else None, predicate=label,
                                    value="" if kind == "identity" else f"v w{rng.randint(1, 4)}", known_from=rng.randint(0, last), basis=basis), basis))
            for _ in range(35):
                one, two = rng.sample(records, 2)
                self.conn.execute("INSERT OR IGNORE INTO assertion_links VALUES (?, ?, ?, ?)", (fiction, one[0], two[0], rng.choice(("changed", "corrected", "conflicts"))))
            for _ in range(6):
                add("notes", entity_id=rng.choice([None, *entities]), chapter=rng.randint(0, last), body=f"note w{rng.randint(1, 4)}")
        return fiction

    def test_every_chapter_matches_the_desktop(self):
        cases = [self.case(name, fiction) for name, fiction in self.demos().items()]
        cases += [self.case(f"tangle {seed}", self.tangle(seed)) for seed in range(25)]
        result = self.node("parity", cases)
        self.assertEqual(result["views"], sum(len(c["shown"]) for c in cases))

    def test_no_view_depends_on_the_future(self):
        worlds = [marked(portable.export_everything(self.conn, f)) for f in (*self.demos().values(), *(self.tangle(s) for s in range(100, 125)))]
        self.assertGreater(self.node("future", worlds)["views"], 300)

    def test_accepts_what_the_desktop_exports_and_refuses_what_it_refuses(self):
        demos = self.demos()
        good = [portable.export_everything(self.conn, f, text=t, notes=n) for f in demos.values() for t in (True, False) for n in (True, False)]
        good += [portable.export_known(self.path, library.get_fiction(self.conn, f), n) for f in demos.values() for n in range(7)]
        good.append(portable.export_everything(self.conn, self.tangle(1)))
        base = json.loads(json.dumps(good[0]))
        bad, rng = [], random.Random(5)
        for table, rows in base["tables"].items():
            for column in portable.TABLES[table]:
                for value in (None, -7, 10**9, "wrong", 1.5, True, [], ""):
                    changed = copy.deepcopy(base)
                    if not rows:
                        continue
                    changed["tables"][table][rng.randrange(len(rows))][column] = value
                    bad.append(changed)
            for change in (lambda t: t.append(copy.deepcopy(t[0])), lambda t: t[0].update(extra=1), lambda t: t.append(5)):
                if rows:
                    changed = copy.deepcopy(base)
                    change(changed["tables"][table])
                    bad.append(changed)
        def circle(d):
            one, two, three = d["tables"]["entities"][:3]
            one["same_as"], two["same_as"], three["same_as"] = two["id"], three["id"], None

        for change in (circle, lambda d: d["tables"]["entities"][0].update(same_as=d["tables"]["entities"][0]["id"]), lambda d: d.update(version=2), lambda d: d["fiction"].update(current_chapter=-1), lambda d: d["fiction"].update(status="x"),
                       lambda d: d["fiction"].update(source_url="javascript:x"), lambda d: d["tables"].update(other=[]), lambda d: d["tables"].pop("chapters"),
                       lambda d: d["tables"].pop("entities"), lambda d: d["tables"].update(notes={})):
            changed = copy.deepcopy(base)
            change(changed)
            bad.append(changed)
        answers = self.node("check", good + bad)
        self.assertEqual([a for a in answers[:len(good)] if a], [])
        refused = 0
        for document, answer in zip(bad, answers[len(good):]):
            try:
                portable.import_world(self.conn, document)
                desktop = None
            except (Invalid, library.NotFound, Exception) as problem:  # The database refuses the rest.
                desktop = str(problem)
            self.conn.rollback()
            if desktop:
                refused += 1
                self.assertTrue(answer, f"The phone accepts what the desktop refuses: {desktop}")
        self.assertGreater(refused, 200)
