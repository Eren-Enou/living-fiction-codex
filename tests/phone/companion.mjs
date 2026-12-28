// Run by tests/test_phone_companion.py. See there.
import { readFileSync } from "node:fs";
import { Refused, buildContext, noHandles, parse } from "../../phone/extraction.js";
import { compose, gather, joining, look } from "../../phone/knowledge.js";
import { newTitle } from "../../phone/model.js";
import { check, indexOf, resolve, suspects } from "../../phone/review.js";
import { sections } from "../../phone/talk.js";
import { worldFor } from "../../phone/transfer.js";

const [, , mode, file] = process.argv, data = JSON.parse(readFileSync(file, "utf8"));
const modes = {
  // What the desktop's parse, resolve and check make of the same answers.
  review: () => data.map(({ document, last, cases }) => {
    const records = gather(document, []);
    return cases.map(({ chapter, later, raw }) => {
      try {
        const found = parse(raw, document.fiction.title, "chapter", chapter).records, index = indexOf(look(records, last, chapter));
        if (resolve(found, index, "chapter").length) return { refused: "references" };
        const items = found.map((r) => ({ key: r.key, kind: r.kind, data: r.data, state: "pending", made: null, also: [] }));
        return { items: check(items, index, indexOf(look(records, last, later)), "chapter").map((p) => ({ key: p.key, data: p.data, problems: p.problems, warnings: p.warnings, needs: p.needs, ready: p.ready, duplicates: p.duplicates.map((d) => [d.id, d.usable]) })) };
      } catch (problem) { if (!(problem instanceof Refused)) throw problem; return { refused: "format", problems: problem.details.length }; }
    });
  }),
  context: () => data.map(({ document, last, cases }) => { const records = gather(document, []); return cases.map(({ chapter, source }) => { const view = look(records, last, chapter); return { context: buildContext(view, source, noHandles()).context, suspects: suspects(view, 30) }; }); }),
  // Adds phone records to a desktop story, and gives the file for the desktop with what the phone shows at each point.
  transfer: () => {
    const { document, progress } = data, title = { ...newTitle({ title: document.fiction.title, position: { volume: null, chapter: progress, page: null } }, new Date()) }, ids = { n: 0 };
    let added = [];
    const ctx = () => ({ titleId: title.id, unit: "chapter", newId: () => `own-${++ids.n}`, now: new Date(1767225600000 + ids.n * 1000) }), all = () => gather(document, added), write = (input) => { added = [...added, ...compose(input, { records: all(), progress, where: String, ...ctx() })]; return added.at(-1); };
    const first = look(all(), progress).entries.filter((e) => e.kind === "character"), corin = first.find((e) => e.name === "Corin Halloran");
    const home = write({ type: "fact", at: 6.5, subject: { name: "Sable Quay", kind: "location" }, label: "trade", value: "Lamps" });
    write({ type: "fact", at: 8, subject: { name: "Sable Quay" }, label: "trade", value: "Nothing, since the fire", replaces: { target_id: home.id, mode: "changed" } });
    write({ type: "relationship", at: 9, subject: { name: "Sable Quay" }, object: { id: corin.id }, label: "birthplace of" });
    write({ type: "fact", at: 9, subject: { id: corin.id }, basis: "theory", value: "He will go back" });
    write({ type: "fact", at: 7, subject: { name: "Sable Kay", kind: "location" }, value: "A harbour" });
    added = added.map((r) => (r.value === "Nothing, since the fire" ? { ...r, origin: "ai", checked: false, source_note: "ash" } : r));
    added.push(joining(look(all(), progress), added.find((r) => r.value === "Sable Kay").subject_id, home.subject_id, ctx()));
    const records = all(), file = worldFor(title, document, added, records, [], "none"), brief = (view) => view.entries.map((e) => [e.name, e.kind, [...e.aliases].sort(), e.history.map((a) => [a.kind, a.predicate, a.value, a.state, a.basis, a.status, a.source_note]).sort((a, b) => (JSON.stringify(a) < JSON.stringify(b) ? -1 : 1))]);
    return { file, shown: Array.from({ length: progress + 1 }, (_, n) => brief(look(records, progress, n))), again: Array.from({ length: progress + 1 }, (_, n) => brief(look(gather(file, []), progress, n))) };
  },
  // Every story's texts name their chapter. `text` is all that a prompt could hold at each point.
  prompts: () => data.map((document) => {
    const last = document.fiction.current_chapter, records = gather(document, []);
    return Array.from({ length: last + 1 }, (_, n) => {
      const view = look(records, last, n), topics = ["refresh", "character", "ties", "mysteries", "theories", "chapter", "open"];
      return JSON.stringify([buildContext(view, view.entries.map((e) => e.name).join(" "), noHandles()).context, topics.map((topic) => [...view.entries.slice(0, 5), null].map((about) => sections({ view, unit: "chapter", topic, words: "", about, journal: [], discussions: [] })))]);
    });
  }),
};
console.log(JSON.stringify(modes[mode]()));
