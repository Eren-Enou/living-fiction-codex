// Backups that disagree, come late, or are damaged. Nothing personal may vanish or return without a word.
import assert from "node:assert/strict";
import { test } from "node:test";
import { ALL, exportDocument, merge, planWorld, readFile, sourceOf } from "../phone/backup.js";
import { DEMO, demoRecords } from "../phone/demo.js";
import story from "../phone/demo-story.js";
import { newEntry, newTitle } from "../phone/model.js";
import { followPrompt } from "../phone/talk.js";

const day = (n) => new Date(Date.UTC(2026, 4, n)), empty = Object.fromEntries(ALL.map((s) => [s, []]));
const title = newTitle({ title: "Kept", position: { volume: null, chapter: 9, page: null } }, day(1));
const note = (body, n) => newEntry({ titleId: title.id, body, position: title.position, unit: "chapter" }, day(n));
const a = note("first", 2), b = note("second", 3), full = { ...empty, titles: [title], journal: [a, b] };
const file = (records) => readFile(JSON.stringify(exportDocument(records, day(20)))).records;
const gone = (store, r, n) => ({ id: `${store}:${r.id}`, deletedAt: day(n).toISOString() });

test("what was deleted here does not return from an older file unless asked", () => {
  const now = { ...full, journal: [b], deleted: [gone("journal", a, 5)] }, plan = merge(now, file(full));
  assert.deepEqual([plan.puts.journal, plan.questions.deleted, plan.counts.journal.deleted], [[], true, 1]);
  assert.deepEqual(merge(now, file(full), { deleted: "back" }).puts.journal, [a]);
  // Changed elsewhere after it was deleted here: the later act counts.
  const edited = { ...a, body: "still wanted", updatedAt: day(6).toISOString() };
  assert.deepEqual(merge(now, file({ ...full, journal: [edited, b] })).puts.journal, [edited]);
});

test("a deleted title keeps everything in it away, and all of it can come back", () => {
  const now = { ...empty, deleted: [gone("titles", title, 5)] }, plan = merge(now, file(full));
  assert.deepEqual([plan.puts, plan.counts.titles.deleted, plan.counts.journal.deleted], [empty, 1, 2]);
  assert.deepEqual(merge(now, file(full), { deleted: "back" }).puts, full);
});

test("a deleted story with a codex can be left out or brought back", () => {
  const other = JSON.parse(JSON.stringify({ ...empty, ...demoRecords(story, day(1)) }).replaceAll('"demo"', '"other"').replaceAll('"demo-world"', '"other-world"')), now = { ...empty, deleted: [{ id: "titles:other", deletedAt: day(5).toISOString() }] };
  assert.deepEqual(merge(now, file(other)).puts, empty);
  const back = merge(now, file(other), { deleted: "back" });
  assert.deepEqual([back.puts.worlds.length, back.puts.batches.length, back.notes], [1, 1, []]);
});

test("deletions travel in a file, but never delete anything", () => {
  const theirs = { ...full, journal: [b], deleted: [gone("journal", a, 5)] };
  const fresh = merge(empty, file(theirs)).puts;
  assert.deepEqual(fresh.deleted, theirs.deleted);
  assert.deepEqual(merge(fresh, file(full)).puts.journal, []);  // An even older file, after reinstalling.
  const plan = merge(full, file(theirs));
  assert.deepEqual(plan.puts, empty);
  assert.match(plan.notes.join(), /still here/);
});

test("two copies that disagree say so, and the same one twice changes nothing", () => {
  const mine = { ...a, body: "mine", updatedAt: day(8).toISOString() }, plan = merge({ ...full, journal: [mine, b] }, file(full));
  assert.deepEqual([plan.puts.journal, plan.counts.journal.older, plan.counts.journal.kept], [[], 1, 1]);
  const after = merge(empty, file(full)).puts;
  assert.deepEqual(merge(after, file(full)).puts, empty);
});

test("notes deleted on the phone stay deleted when a desktop story is imported again", () => {
  const world = { format: "codex-world", version: 1, fiction: { title: "Old", author: "", cover_url: "", source_url: "", status: "reading", current_chapter: 3 }, tables: { chapters: [{ number: 1 }], notes: [{ id: 1, chapter: 1, body: "x", created_at: "2026-01-01 10:00:00" }] } };
  const first = planWorld(empty, world, day(1)).puts, id = `${sourceOf(world)}-n1`;
  assert.equal(first.journal[0].id, id);
  const plan = planWorld({ ...empty, ...first, journal: [], deleted: [{ id: `journal:${id}`, deletedAt: day(2).toISOString() }] }, world, day(3));
  assert.deepEqual([plan.puts.journal, plan.notes], [[], ["Notes you deleted on this phone stay deleted."]]);
});

test("an import does not say how many notes wait further on", () => {
  const later = { ...a, id: "desktop-1-n9", position: { volume: null, chapter: 12, page: null } }, plan = merge(empty, file({ ...full, journal: [a, later] }));
  assert.deepEqual([plan.puts.journal.length, plan.counts.journal.added], [2, 1]);
});

const base = { titleId: title.id, unit: "chapter", createdAt: day(1).toISOString(), updatedAt: day(1).toISOString() };
const entity = { ...base, id: "e", type: "entity", kind: "character", introduced_in: 1 };
const named = { ...base, id: "a", type: "assertion", kind: "name", subject_id: "e", object_id: null, predicate: "primary", value: "First", known_from: 1, basis: "narrative", links: [] };
const library = (record) => file({ ...full, knowledge: [entity, record] });

test("a newer copy cannot replace verified wording or strip AI provenance", () => {
  const changed = { ...named, value: "Second", updatedAt: day(2).toISOString() };
  for (const old of [named, { ...named, origin: "ai", checked: true }, { ...named, origin: "ai", checked: false }]) {
    const plan = merge(library(old), library(changed));
    assert.deepEqual(plan.puts.knowledge, []);
    assert.match(plan.notes.join(), /kept/);
  }
  const pending = { ...named, origin: "ai", checked: false };
  assert.deepEqual(merge(library(pending), library({ ...changed, origin: "ai", checked: false })).puts.knowledge.map((r) => r.value), ["Second"]);
});

test("a backup cannot move a record to a different story by reusing its id", () => {
  const other = newTitle({ title: "Other" }, day(1));
  const incoming = file({ ...empty, titles: [other], journal: [{ ...a, titleId: other.id, updatedAt: day(4).toISOString() }] });
  assert.deepEqual(merge(full, incoming).puts.journal, []);
});

test("import counts and deletion questions exclude later records, even when progress moves back", () => {
  const future = { ...named, known_from: 99 };
  const copy = library(future);
  const plan = merge(full, copy);
  assert.equal(plan.counts.knowledge.added, 1);
  assert.equal(plan.puts.knowledge.length, 2);
  const deleted = { ...full, deleted: [gone("knowledge", future, 4)] };
  assert.equal(merge(deleted, copy).questions.deleted, false);
  const earlier = { ...title, position: { ...title.position, chapter: 0 }, updatedAt: day(4).toISOString() };
  const back = merge(full, { ...copy, titles: [earlier] });
  assert.equal(back.counts.knowledge.added, 0);
});

test("damaged records of deletions and kept questions are refused", () => {
  const preset = { id: "p", topic: "open", text: "Why?", createdAt: day(1).toISOString(), updatedAt: day(1).toISOString() };
  assert.deepEqual(file({ ...empty, presets: [preset] }).presets, [preset]);
  for (const bad of [{ deleted: [{ id: "nothing", deletedAt: day(1).toISOString() }] }, { deleted: [{ id: "worlds2:x", deletedAt: day(1).toISOString() }] }, { deleted: [{ id: "journal:x", deletedAt: "soon" }] }, { presets: [{ ...preset, topic: "constructor" }] }]) assert.throws(() => file({ ...empty, ...bad }), /damaged/);
});

test("the demo is a valid story and stays out of files", () => {
  const demo = demoRecords(story, day(1)), all = { ...empty, ...demo };
  assert.deepEqual(file(all), empty);
  // Checked by the rules for files, under another id.
  const other = JSON.parse(JSON.stringify(all).replaceAll('"demo"', '"other"').replaceAll('"demo-world"', '"other-world"'));
  assert.deepEqual(file(other).batches, other.batches);
  assert.deepEqual(file(other).discussions, other.discussions);
  assert.deepEqual(file(other).worlds, other.worlds);
  // A real story of the same name is not put into it.
  const real = planWorld(all, { ...story, fiction: { ...story.fiction, author: "Someone" } }, day(2));
  assert.deepEqual([real.isNew, real.title.id === DEMO], [true, false]);
  assert.equal(planWorld({ ...all, worlds: [] }, { ...story, fiction: { ...story.fiction, author: "Someone" } }, day(2)).isNew, true);
});

test("a follow-up in the same chat says where the reader is now", () => {
  const text = followPrompt({ title: "Kept", unit: "chapter", view: { chapter: 9 }, words: " And then? " });
  assert.match(text, /up to chapter 9 and no further\. Still no spoilers/);
  assert.match(text, /\n\nAnd then\?\n$/);
});
