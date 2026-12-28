// Run by tests/test_phone_codex.py. See there.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { findEntry, gather, look, refresher, search, sentence } from "../../phone/knowledge.js";
import { checkWorld } from "../../phone/worldfile.js";

const [, , mode, file] = process.argv, data = JSON.parse(readFileSync(file, "utf8"));
const RECORD = ["id", "kind", "subject_id", "object_id", "subject", "object", "predicate", "value", "known_from", "basis", "status", "source_note", "state", "superseded_by", "supersedes", "conflicts_with"];
const only = (keys) => (r) => Object.fromEntries(keys.map((k) => [k, Array.isArray(r[k]) ? [...r[k]].sort((a, b) => a - b) : r[k]]));
const record = only(RECORD), ids = (list) => list.map((x) => x.id ?? x);
const entry = (e) => ({ ...only(["id", "kind", "introduced_in", "merged_ids", "resolved", "name"])(e), aliases: e.aliases, history: e.history.map(record), facts: ids(e.facts) });
const byId = (a, b) => a.id - b.id;

function plain(view) {
  return { chapter: view.chapter, entries: view.entries.map(entry).sort(byId), relationships: view.relationships.map(record), theories: view.theories.map(record),
    names: Object.fromEntries(Object.entries(view.own_names ?? Object.fromEntries(view.ownNames)).sort()), chapters: view.chapters.map(only(["number", "title"])),
    notes: view.notes.map(only(["id", "entity_id", "chapter", "body", "entry"])), checkpoints: view.checkpoints.map(only(["chapter", "since", "recap"])), duplicates: view.duplicates.map(only(["id", "entry_id"])) };
}
const found = (list) => list.map((r) => ({ id: r.id ?? r.entry.id, matches: r.matches }));
// Everything a screen can derive from a view.
const derived = (view) => JSON.stringify([plain(view), refresher(view), [...view.records.values()].map((a) => sentence(view, a)), ["a", "w1", "zq", "corin", "is really", ...view.entries.map((e) => e.name)].map((q) => found(search(view, q, 1e6)))],
  (k, v) => (v instanceof Map ? [...v] : v));

const modes = {
  parity() {
    let views = 0;
    for (const { name, document, shown } of data) {
      checkWorld(document);
      const records = gather(document, []);
      shown.forEach((desktop, n) => {
        const view = look(records, shown.length - 1, n), where = `${name} at ${n}`, mine = refresher(view), theirs = desktop.refresher;
        assert.deepEqual(plain(view), plain(desktop.world), where);
        assert.deepEqual({ since: mine.since, characters: ids(mine.characters), mysteries: ids(mine.mysteries), more: mine.moreMysteries, theories: ids(mine.theories),
          developments: mine.developments.map((d) => ({ ...d, records: ids(d.records) })) },
        { since: theirs.since, characters: theirs.characters, mysteries: theirs.mysteries, more: theirs.more_mysteries, theories: ids(theirs.theories),
          developments: theirs.developments.map((d) => ({ ...d, records: ids(d.records) })) }, where);
        for (const [q, results] of Object.entries(desktop.search)) assert.deepEqual(found(search(view, q, 1e6)), found(results), `${where}, searching ${q}`);
        views++;
      });
    }
    return { views };
  },
  // The same view must come out if later chapters were never written down, and no later text may be in it.
  future() {
    let views = 0;
    for (const document of data) {
      const last = document.fiction.current_chapter, everything = gather(document, []), before = JSON.stringify(everything);
      const copies = new Set(document.tables.entities.filter((e) => e.same_as !== null).map((e) => e.id));
      for (let n = 0; n <= last; n++) {
        const t = document.tables, known = new Set(t.assertions.filter((a) => a.known_from <= n).map((a) => a.id));
        const needed = new Set(t.entities.filter((e) => e.introduced_in <= n).map((e) => e.same_as));
        // A second copy of an entry can carry records dated before it. They are known, so the copy stays.
        for (const a of t.assertions) if (known.has(a.id)) for (const id of [a.subject_id, a.object_id]) if (copies.has(id)) needed.add(id);
        for (const x of t.notes) if (x.chapter <= n && copies.has(x.entity_id)) needed.add(x.entity_id);
        const past = { ...document, tables: { ...t, chapters: t.chapters.filter((c) => c.number <= n), entities: t.entities.filter((e) => e.introduced_in <= n || needed.has(e.id)),
          assertions: t.assertions.filter((a) => known.has(a.id)), assertion_links: t.assertion_links.filter((l) => known.has(l.source_id) && known.has(l.target_id)),
          notes: t.notes.filter((x) => x.chapter <= n), checkpoints: t.checkpoints.filter((c) => c.chapter <= n) } };
        const output = derived(look(everything, last, n));
        for (const [, chapter] of output.matchAll(/zq(\d+)z/g)) assert.ok(Number(chapter) <= n, `chapter ${chapter} is visible at ${n}`);
        const without = derived(look(gather(past, []), n)), i = [...output].findIndex((c, k) => c !== without[k]);
        assert.ok(output === without, `${document.fiction.title} at ${n} differs: …${output.slice(Math.max(0, i - 300), i + 80)}… or …${without.slice(Math.max(0, i - 20), i + 80)}…`);
        for (const e of t.entities) if (e.introduced_in > n && !needed.has(e.id) && e.same_as === null) assert.equal(findEntry(look(everything, last, n), e.id), undefined);
        views++;
      }
      assert.equal(JSON.stringify(everything), before, "looking changes nothing");
    }
    return { views };
  },
  check: () => data.map((document) => { try { checkWorld(document); return null; } catch (problem) { return problem.message; } }),
};
console.log(JSON.stringify(modes[mode]()));
