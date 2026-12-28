"""Suggestions, prompts and files for the desktop: the phone must judge as the desktop does, which is its specification.

tests/phone/companion.mjs runs the phone's code on the same worlds and answers.
"""

import json
import random
import re

from codex import library, portable
from codex.db import Invalid
from codex.extraction import build_context
from codex.extraction import format as fmt
from codex.maintenance import suspects
from codex.review import Index, check, resolve
from tests import test_phone_codex as codex_tests  # Its class by name here would run its tests twice.
from tests.test_phone_codex import SCRIPT, marked


class PhoneCompanion(codex_tests.PhoneCodex):
    script = SCRIPT.with_name("companion.mjs")
    # The comparisons of PhoneCodex run in their own module.
    test_every_chapter_matches_the_desktop = test_no_view_depends_on_the_future = None
    test_accepts_what_the_desktop_exports_and_refuses_what_it_refuses = None

    def worlds(self, tangles):
        return [*self.demos().values(), *(self.tangle(s) for s in tangles)]

    def answers(self, rng, fiction, world):
        """Answers that are right, doubtful and wrong, about things that are known, hidden and invented."""
        ids = [r[0] for r in self.conn.execute("SELECT id FROM entities WHERE fiction_id = ?", (fiction["id"],))]
        records = [r[0] for r in self.conn.execute("SELECT id FROM assertions WHERE fiction_id = ?", (fiction["id"],))]
        shown = [i for e in world["entries"] for i in (e["id"], *e["merged_ids"])]
        known = [a["id"] for e in world["entries"] for a in e["history"]]
        names = [n for e in world["entries"] for n in (e["name"], *e["aliases"])]
        wild = rng.random() < 0.3
        invented = ["Pell", "Pel", "Orrin Vane", "the Sparrow", "Corin Haloran", "N1", "N 1 w2"]

        def ref():
            pick = rng.random()
            if pick < 0.45 and shown:
                return rng.choice(shown)
            if pick < 0.6:
                return rng.choice(ids) if wild else rng.choice(names or invented)
            return rng.choice(["one", "two", *(names or invented), *(["Nobody", 10**7] if wild else [])])

        def links():
            if rng.random() < 0.6:
                return {}
            target = rng.choice([*(known or [1]), "f0", "f1", *(records if wild else [])])
            return {"replaces": [{"record": target, "how": rng.choice(("changed", "corrected", "conflicts"))}]}

        def basis():
            return rng.choice(("narrative", "narrative", "interpretation", "theory"))

        document = {"format": "codex-proposals", "version": 1, "fiction": fiction["title"], "chapter": world["chapter"],
                    "entities": [{"key": k, "kind": rng.choice(("character", "location")), "name": rng.choice([*names, *invented]), "description": "New."}
                                 for k in ("one", "two")],
                    "facts": [{"key": f"f{i}", "entry": ref(), "label": rng.choice(("home", "Resolution", "description")), "text": f"v w{rng.randint(1, 4)}",
                               "basis": basis(), **links()} for i in range(5)],
                    "names": [{"entry": ref(), "name": rng.choice([*names, *invented]), "main": rng.random() < 0.3}],
                    "relationships": [{"from": ref(), "to": ref(), "label": "ally of", "basis": basis(), **links()} for _ in range(3)],
                    "identities": [{"entry": ref(), "is": ref(), "basis": basis()}]}
        if rng.random() < 0.15:
            row = rng.choice(document["facts"])
            row[rng.choice(("basis", "label", "text", "entry", "key"))] = rng.choice((None, "", 5, -1, 1.5, True, [], {}, "f1"))
        return "Here it is:\n```json\n" + json.dumps(document) + "\n```"

    def test_suggestions_are_judged_as_on_the_desktop(self):
        rng, data, expected = random.Random(3), [], []
        for f in self.worlds(range(200, 212)):
            fiction, cases, wanted = library.get_fiction(self.conn, f), [], []
            last = fiction["current_chapter"]
            for _ in range(24):
                chapter = rng.randint(1, last)
                world, later = self.at(chapter, f), rng.randint(chapter, last)
                raw = self.answers(rng, fiction, world)
                cases.append({"chapter": chapter, "later": later, "raw": raw})
                wanted.append(self.desktop(raw, fiction["title"], chapter, world, self.at(later, f)))
            data.append({"document": portable.export_everything(self.conn, f), "last": last, "cases": cases})
            expected.append(wanted)
        judged = 0
        for story, wanted, got in zip(data, expected, self.node("review", data)):
            for case, w, g in zip(story["cases"], wanted, got):
                self.assertEqual(g, w, case)
                judged += len(w.get("items", ()))
        flat = [w for wanted in expected for w in wanted]
        self.assertGreater(judged, 1000)
        self.assertGreater(sum(w.get("refused") == "references" for w in flat), 10)
        self.assertGreater(sum(w.get("refused") == "format" for w in flat), 10)

    def desktop(self, raw, title, chapter, world, later):
        try:
            records, _ = fmt.parse(raw, title, chapter)
        except Invalid as problem:
            return {"refused": "format", "problems": len(problem.details)}
        index = Index(world)
        if resolve(records, index):
            return {"refused": "references"}
        items = [{"id": r["key"], "key": r["key"], "kind": r["kind"], "data": r["data"], "state": "pending", "made": None} for r in records]
        def said(messages):  # The phone does not speak of chapters where a title may count pages, or of batches.
            for theirs, ours in (("proposal from this chapter", "suggestion here"), ("in this batch", "in this answer"), ("at this chapter", "at this point")):
                messages = [m.replace(theirs, ours) for m in messages]
            return messages

        return {"items": [{"key": p["key"], "data": p["data"], "problems": said(p["problems"]), "warnings": said(p["warnings"]), "needs": p["needs"], "ready": p["ready"],
                           "duplicates": [[d["id"], d["usable"]] for d in p["duplicates"]]} for p in check(items, index, Index(later))]}

    def test_requests_hold_what_the_desktop_would_send(self):
        data, expected = [], []
        for f in self.worlds(range(300, 312)):
            last = library.get_fiction(self.conn, f)["current_chapter"]
            cases = [{"chapter": n, "source": s} for n in range(last + 1) for s in ("", "Corin met the Heron at N3 and N1 w2, by the ledger")]
            data.append({"document": portable.export_everything(self.conn, f), "last": last, "cases": cases})
            expected.append([(build_context(self.at(c["chapter"], f), c["source"]), suspects(self.at(c["chapter"], f))) for c in cases])
        for wanted, got in zip(expected, self.node("context", data)):
            for (context, pairs), g in zip(wanted, got):
                ours, theirs = g["context"], json.loads(json.dumps(context))
                for c in (ours, theirs):  # Both sort by name. Equal names may come in either order.
                    c["entries"].sort(key=lambda e: e["id"])
                    for group in c.get("other_entries", {}).values():
                        group.sort()
                    c.get("left_out", []).sort(key=lambda x: x["entry"])
                self.assertEqual(ours, theirs)
                self.assertEqual(sorted((p["a"], p["b"]) for p in g["suspects"]), sorted((p["a"], p["b"]) for p in pairs))

    def test_no_prompt_depends_on_the_future(self):
        worlds = [marked(portable.export_everything(self.conn, f)) for f in self.worlds(range(400, 410))]
        full = 0
        for story in self.node("prompts", worlds):
            for n, text in enumerate(story):
                chapters = [int(c) for c in re.findall(r"zq(\d+)z", text)]
                self.assertLessEqual(max(chapters, default=0), n)
                full += n in chapters
        self.assertGreater(full, 50)

    def test_the_desktop_can_open_what_the_phone_sends(self):
        lantern = self.demos()["lantern"]
        document = portable.export_everything(self.conn, lantern)
        result = self.node("transfer", {"document": document, "progress": 10})
        with self.conn:
            new = portable.import_world(self.conn, json.loads(json.dumps(result["file"])))
        self.assertEqual(library.get_fiction(self.conn, new)["current_chapter"], 10)
        for n, (phone, again) in enumerate(zip(result["shown"], result["again"])):
            desktop = sorted([e["name"], e["kind"], sorted(e["aliases"]), sorted([a["kind"], a["predicate"], a["value"], a["state"], a["basis"], a["status"], a["source_note"]]
                                                                          for a in e["history"])] for e in self.at(n, new)["entries"])
            again = sorted([e[0], e[1], e[2], sorted(e[3])] for e in again)
            self.assertEqual(again, desktop, n)
            if n != 6 and n != 7:  # What was learned in chapter 6.5 is dated 7: later, never earlier.
                self.assertEqual(sorted([e[0], e[1], e[2], sorted(e[3])] for e in phone), desktop, n)
        self.assertIn("Sable Quay", {e["name"] for e in self.at(10, new)["entries"]})
        self.assertEqual({e["name"] for e in self.at(6, new)["entries"]} & {"Sable Quay"}, set())
