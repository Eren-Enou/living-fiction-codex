import assert from "node:assert/strict";
import { test } from "node:test";
import { FORMAT, exportDocument, merge, planWorld, readFile, sourceOf } from "../phone/backup.js";
import { compose, gather, look, search, withdraw } from "../phone/knowledge.js";
import { advance, arrange, at, calendar, caughtUp, dayOf, lastRead, milestones, newEntry, newTitle, place, readNumber, remaining, reached, setStatus, step, totals, webLink } from "../phone/model.js";

const NOW = new Date("2026-05-10T12:00:00Z"), later = (minutes) => new Date(NOW.getTime() + minutes * 60_000);
const serial = (more) => newTitle({ title: "The Glass Orchard", position: { volume: null, chapter: 10, page: null }, ...more }, NOW);
const read = (title, to, sessions, now) => {
  const r = advance(title, { [title.unit]: to }, sessions, now);
  const rest = sessions.filter((s) => s.id !== r.session?.id && s.id !== r.removed);
  return { title: r.title, sessions: r.session ? [...rest, r.session] : rest };
};
const empty = { titles: [], sessions: [], journal: [], worlds: [], knowledge: [], discussions: [], batches: [], presets: [], tastes: [], deleted: [] };

test("positions allow interludes and either decimal mark, and nothing else", () => {
  for (const [text, value] of [["10", 10], ["10.5", 10.5], ["10,25", 10.25], [" 7 ", 7], ["", null], ["-1", undefined], ["1e3", undefined], ["10.555", undefined], ["ten", undefined], ["9999999", undefined]]) assert.equal(readNumber(text), value);
  assert.equal(step(serial({ position: { chapter: 10.5 } })), 11);
  assert.equal(place({ volume: 3, chapter: 41, page: null }, "chapter"), "Vol. 3, Ch. 41");
});

test("a serial is behind or caught up, never unfinished", () => {
  assert.equal(remaining(serial()), "");
  assert.equal(remaining(serial({ length: 12 })), "2 chapters behind");
  assert.equal(remaining(serial({ length: 10 })), "Caught up");
  assert.ok(caughtUp(serial({ length: 10 })) && !caughtUp(serial()));
  assert.equal(remaining(serial({ ongoing: false, unit: "page", length: 300, position: { page: 299 } })), "1 page left");
});

test("chapters read in one sitting are one session", () => {
  let s = read(serial(), 11, [], NOW);
  s = read(s.title, 12, s.sessions, later(10));
  s = read(s.title, 13, s.sessions, later(20));
  assert.equal(s.sessions.length, 1);
  assert.deepEqual([s.sessions[0].from.chapter, s.sessions[0].to.chapter], [10, 13]);
  s = read(s.title, 14, s.sessions, later(200));
  assert.equal(s.sessions.length, 2);
  assert.deepEqual(totals(s.sessions), { chapter: 4 });
});

test("a correction is not reading", () => {
  let s = read(serial(), 15, [], NOW);
  s = read(s.title, 11, s.sessions, later(1));
  assert.deepEqual([at(s.title), totals(s.sessions)], [11, { chapter: 1 }]);
  s = read(s.title, 10, s.sessions, later(2));
  assert.deepEqual([at(s.title), s.sessions], [10, []]);
  s = read(read(serial(), 12, [], NOW).title, 5, read(serial(), 12, [], NOW).sessions, later(500));
  assert.deepEqual([at(s.title), totals(s.sessions)], [5, { chapter: 2 }]);  // Long after, the history stands.
});

test("reading a planned or paused title makes it current", () => {
  for (const status of ["planned", "paused", "dropped"]) assert.equal(read(serial({ status }), 11, [], NOW).title.status, "reading");
  assert.equal(read(serial({ status: "completed" }), 11, [], NOW).title.status, "completed");
  const done = setStatus(serial(), "completed", NOW);
  assert.equal(setStatus(done, "reading", NOW).finishedAt, null);
});

test("the library sorts by reading and finds text without accents", () => {
  const a = serial({ title: "Zoë's Tower" }), b = serial({ title: "Alder", status: "paused" });
  const { sessions } = read(b, 11, [], later(60));
  assert.deepEqual(arrange([a, b], sessions).map((t) => t.title), ["Alder", "Zoë's Tower"]);
  assert.deepEqual(arrange([a, b], sessions, { query: "zoe" }).map((t) => t.title), ["Zoë's Tower"]);
  assert.deepEqual(arrange([a, b], sessions, { status: "paused" }).map((t) => t.title), ["Alder"]);
  assert.deepEqual([...lastRead([{ ...sessions[0], setup: true }])], []);
});

test("history counts days on the reader's clock and keeps units apart", () => {
  const late = new Date(2026, 4, 9, 23, 50), s = read(serial(), 11, [], late).sessions;
  const days = calendar(s, 7, new Date(2026, 4, 10, 0, 10));
  assert.equal(days.length, 7);
  assert.deepEqual(days.filter((d) => d.sessions.length).map((d) => d.day), [dayOf(late)]);
  assert.deepEqual(totals([{ ...s[0], setup: true }]), {});
  const book = serial({ unit: "page", position: { page: 0 } });
  assert.deepEqual(totals([...s, ...read(book, 40, [], NOW).sessions]), { chapter: 1, page: 40 });
  assert.equal(calendar([], 40, new Date(2026, 2, 30, 12)).at(-1).day, "2026-03-30");  // Across a clock change.
});

test("milestones are reached once, by reading", () => {
  const t = serial({ position: { chapter: 98 } });
  let s = read(t, 101, [], NOW);
  s = read(s.title, 102, s.sessions, later(100));
  assert.deepEqual(milestones([s.title], s.sessions).map((m) => m.text).sort(), ["Reached chapter 100 of The Glass Orchard", "Started The Glass Orchard"]);
  assert.deepEqual(milestones([t], [{ ...s.sessions[0], setup: true }]), []);
});

const library = () => {
  const s = read(serial({ link: "https://example.com/", author: "A" }), 11, [], NOW);
  return { ...empty, titles: [s.title], sessions: s.sessions, journal: [newEntry({ titleId: s.title.id, kind: "review", body: "<b>Good</b>", rating: 4, position: s.title.position, unit: "chapter" }, NOW)] };
};
const through = (records) => readFile(JSON.stringify(exportDocument(records, NOW))).records;

test("export and import lose nothing", () => {
  const mine = library(), back = through(mine);
  assert.deepEqual(back, mine);
  const { puts, counts } = merge(empty, back);
  assert.deepEqual(puts, mine);
  assert.equal(counts.titles.added, 1);
  assert.deepEqual(merge(mine, back).puts, empty);  // Again adds nothing.
});

test("the newer record wins, whichever side it is on", () => {
  const old = library(), fresh = structuredClone(old);
  fresh.titles[0] = { ...fresh.titles[0], title: "Renamed", updatedAt: later(5).toISOString() };
  assert.equal(merge(old, fresh).puts.titles[0].title, "Renamed");
  assert.deepEqual(merge(fresh, old).puts.titles, []);
  assert.deepEqual(merge(old, empty).puts, empty);  // A shorter file removes nothing.
});

test("damaged and foreign files are refused", () => {
  const good = () => JSON.parse(JSON.stringify(exportDocument(library(), NOW)));
  const bad = [(f) => { f.titles[0].cover = "https://example.com/x.png"; }, (f) => { f.titles[0].link = "javascript:alert(1)"; }, (f) => { f.titles[0].status = "constructor"; },
    (f) => { f.titles[0].position.chapter = "9"; }, (f) => { f.titles[0].position = null; }, (f) => { f.sessions[0].titleId = "x"; }, (f) => { f.journal[0].rating = 9; },
    (f) => { f.journal[0].createdAt = "soon"; }, (f) => { delete f.sessions; }, (f) => { f.titles.push(f.titles[0]); }, (f) => { f.titles[0] = 5; }, (f) => { f.version = 6; }, (f) => { delete f.knowledge; }, (f) => { f.format = "x"; }];
  for (const change of bad) { const f = good(); change(f); assert.throws(() => readFile(JSON.stringify(f)), Error, String(change)); }
  for (const text of ["", "null", "5", JSON.stringify(good()).slice(0, 80)]) assert.throws(() => readFile(text), /not a Codex file/);
  const extra = good(); extra.titles[0].surprise = 1;
  assert.ok(!("surprise" in readFile(JSON.stringify(extra)).records.titles[0]));
  assert.equal(good().format, FORMAT);
});

test("links are web addresses", () => {
  assert.equal(webLink(" royalroad.com/fiction/1 "), "https://royalroad.com/fiction/1");
  assert.equal(webLink(""), "");
  for (const l of ["javascript:x", "data:text/html,x", "http://"]) assert.throws(() => webLink(l));
});

test("a file from the first version is still read", () => {
  const old = JSON.parse(JSON.stringify(exportDocument(library(), NOW)));
  old.version = 1;
  delete old.knowledge; delete old.discussions; delete old.batches; delete old.presets; delete old.deleted;
  old.titles[0].id = "desktop-1";
  old.sessions[0].titleId = old.journal[0].titleId = "desktop-1";
  old.worlds = [{ id: "desktop-1-world", titleId: "desktop-1", document: world(), updatedAt: NOW.toISOString() }];
  const { records } = readFile(JSON.stringify(old));
  assert.deepEqual([records.knowledge, records.worlds[0].source, records.worlds[0].document], [[], "desktop-1", world()]);
});

// Corin is a merchant from chapter 2. At 9 he turns out to be a prince, and the Heron.
const world = (chapter = 5, change = () => {}) => {
  const w = { format: "codex-world", version: 1, spoilers: "", fiction: { title: "Lantern Road", author: "S", cover_url: "", source_url: "", status: "reading", current_chapter: chapter }, tables: {
    chapters: Array.from({ length: 13 }, (_, number) => ({ number, title: "", body: "" })),
    entities: [{ id: 1, kind: "character", introduced_in: 2, same_as: null }, { id: 2, kind: "character", introduced_in: 3, same_as: null }],
    assertions: [
      { id: 1, kind: "name", subject_id: 1, predicate: "primary", value: "Corin", object_id: null, known_from: 2 }, { id: 2, kind: "name", subject_id: 2, predicate: "primary", value: "The Heron", object_id: null, known_from: 3 },
      { id: 3, kind: "fact", subject_id: 1, predicate: "work", value: "Merchant", object_id: null, known_from: 2 }, { id: 4, kind: "fact", subject_id: 1, predicate: "work", value: "Prince", object_id: null, known_from: 9 },
      { id: 5, kind: "identity", subject_id: 2, predicate: "", value: "", object_id: 1, known_from: 9 }],
    assertion_links: [{ source_id: 4, target_id: 3, mode: "corrected" }],
    notes: [{ id: 3, entity_id: 1, chapter: 5, body: "Hm.", created_at: "2026-01-03T00:00:00Z" }, { id: 4, entity_id: 1, chapter: 10, body: "I knew it!", created_at: "2026-01-04T00:00:00Z" }],
    reading_sessions: [{ from_chapter: 0, to_chapter: 4, read_at: "2026-01-01T00:00:00Z" }, { from_chapter: 4, to_chapter: chapter, read_at: "2026-01-02T00:00:00Z" }] } };
  change(w);
  return w;
};
const apply = (current, { puts }) => Object.fromEntries(Object.entries(current).map(([s, rows]) => [s, [...rows.filter((r) => !puts[s].some((p) => p.id === r.id)), ...puts[s]]]));
const bring = (current, w, choice) => planWorld(current, readFile(JSON.stringify(w)).world, later(60), choice);
const count = ({ puts }) => Object.values(puts).flat().length;

test("a desktop story becomes a title, and coming again does not double it", () => {
  const plan = bring(empty, world()), mine = apply(empty, plan);
  assert.deepEqual([plan.isNew, mine.titles[0].title, at(mine.titles[0]), mine.sessions.length, mine.journal.length], [true, "Lantern Road", 5, 2, 2]);
  assert.deepEqual(mine.worlds[0].document, world());  // Kept whole.
  assert.deepEqual([count(bring(mine, world())), bring(mine, world()).questions], [0, {}]);
  assert.deepEqual(through(mine), mine);
  assert.ok(bring(empty, world(400)).puts.sessions[1].setup);  // Setting progress is not reading.
  assert.throws(() => bring(empty, world(5, (w) => { w.tables.notes[0].body = 5; })), /damaged/);
});

test("a phone backup cannot replace a verified fact inside a desktop story", () => {
  const mine = apply(empty, bring(empty, world(5, (w) => { w.tables.assertions[2].status = "verified"; })));
  const copy = structuredClone(mine);
  copy.worlds[0].updatedAt = later(99).toISOString();
  copy.worlds[0].document.tables.assertions[2].value = "Trader";
  const plan = merge(mine, through(copy));
  assert.deepEqual(plan.puts.worlds, []);
  assert.match(plan.notes.join(), /kept/);
});

test("a desktop note from a chapter ahead stays out of the journal until then", () => {
  const { titles: [title], journal } = apply(empty, bring(empty, world()));
  assert.deepEqual(journal.filter((e) => reached(e, title)).map((e) => e.body), ["Hm."]);
  assert.equal(journal.filter((e) => reached(e, { ...title, position: { chapter: 10 } })).length, 2);
  assert.ok(reached(newEntry({ position: { chapter: 99 }, unit: "chapter" }, NOW), title));  // The reader's own words are never hidden.
});

test("a story imported again never replaces progress or notes made on the phone", () => {
  const mine = apply(empty, bring(empty, world()));
  mine.titles[0] = { ...mine.titles[0], position: { ...mine.titles[0].position, chapter: 7 }, cover: "x", updatedAt: "2026-01-02T01:00:00.000Z" };
  mine.journal[0] = { ...mine.journal[0], body: "Edited", updatedAt: NOW.toISOString() };
  const behind = bring(mine, world(6));
  assert.deepEqual([behind.puts.titles, behind.puts.journal, behind.questions], [[], [], {}]);
  assert.equal(behind.notes.length, 2);
  const ahead = bring(mine, world(12, (w) => { w.fiction.author = "S"; }));
  assert.deepEqual([ahead.puts.titles, ahead.questions.progress], [[], { here: 7, there: 12 }]);
  const moved = bring(mine, world(12), { progress: "file" }).puts.titles[0];
  assert.deepEqual([at(moved), moved.cover], [12, "x"]);  // Only the position changes.
});

test("a story can join the title the reader already keeps", () => {
  const own = serial({ title: "Lantern road", position: { volume: null, chapter: 8, page: null } }), have = { ...empty, titles: [own] };
  const joined = bring(have, world());
  assert.deepEqual([joined.questions, joined.puts.titles, joined.puts.worlds[0].titleId], [{ join: true }, [], own.id]);
  const mine = apply(have, joined);
  assert.equal(count(bring(mine, world())), 0);  // Found again under the reader's own title.
  assert.deepEqual(through(mine), mine);
  const apart = bring(have, world(), { join: false });
  assert.deepEqual([apart.isNew, apart.puts.titles[0].id], [true, sourceOf(world())]);
  // Chapters already recorded on the phone are not counted twice.
  const session = read(serial({ id: own.id, position: { chapter: 0 } }), 3, [], NOW).sessions[0];
  assert.deepEqual(bring({ ...have, sessions: [session] }, world()).puts.sessions.map((s) => s.from.chapter), [4]);
});

test("a file that holds less asks before it replaces, and phone records keep their anchors", () => {
  const mine = apply(empty, bring(empty, world()));
  const less = world(5, (w) => { w.tables.assertions = w.tables.assertions.slice(0, 3); w.tables.assertion_links = []; });
  assert.deepEqual([bring(mine, less).questions, bring(mine, less).puts.worlds], [{ records: true }, []]);
  assert.equal(bring(mine, less, { records: "file" }).puts.worlds.length, 1);
  const more = world(5, (w) => { w.tables.assertions[2].value = "Trader"; });
  assert.deepEqual([bring(mine, more).questions, bring(mine, more).puts.worlds.length], [{}, 1]);

  mine.knowledge = write(mine, { type: "fact", at: 5, subject: { name: "corin" }, value: "Left-handed" });
  assert.equal(mine.knowledge[0].subject_id, 1);
  assert.equal(bring(mine, more).puts.worlds.length, 1);
  assert.equal(bring(mine, more).puts.knowledge.length, 0);
  // Another database, where 1 is somebody else.
  const other = world(5, (w) => { w.tables.assertions[0].value = "Ilse"; });
  assert.deepEqual([bring(mine, other, { records: "file" }).puts.worlds, bring(mine, other).notes.length], [[], 1]);
  const theirs = { ...mine, knowledge: [], worlds: [{ ...mine.worlds[0], document: other, updatedAt: later(99).toISOString() }] }, plan = merge(mine, through(theirs));
  assert.deepEqual([plan.puts.worlds, plan.notes.length], [[], 1]);
});

const recordsOf = (all) => gather(all.worlds[0]?.document, all.knowledge);
const write = (all, input, progress = at(all.titles[0])) => { let n = all.knowledge.length; return compose(input, { records: recordsOf(all), progress, titleId: all.titles[0].id, unit: "chapter", where: (p) => `Ch. ${p}`, newId: () => `k${++n}`, now: later(n) }); };

test("the example from the brief: a merchant, until he is a prince", () => {
  const records = recordsOf(apply(empty, bring(empty, world())));
  const before = look(records, 12, 8), after = look(records, 12, 9);
  assert.deepEqual(before.entries.map((e) => [e.name, e.aliases, e.facts.map((f) => [f.value, f.state, f.superseded_by])]), [["Corin", [], [["Merchant", "current", []]]], ["The Heron", [], []]]);
  assert.deepEqual(after.entries.map((e) => [e.name, e.aliases, e.facts.map((f) => f.value)]), [["Corin", ["The Heron"], ["Prince"]]]);
  for (const q of ["prince", "really"]) assert.deepEqual([search(before, q).length, search(after, q).length], [0, 1]);
  for (const point of [13, -1, NaN, undefined && 0, "9x"]) if (point !== undefined) assert.throws(() => look(records, 12, point));
  assert.throws(() => look(records, 5, 9), /not read that far/);
});

test("the phone can keep a story by itself", () => {
  const all = { ...empty, titles: [serial()], knowledge: [] }, add = (input) => { all.knowledge = [...all.knowledge, ...write(all, input)]; return all.knowledge.at(-1); };
  add({ type: "fact", at: 2, subject: { name: "Maren", kind: "character" }, value: "A diver" });
  const home = add({ type: "fact", at: 3, subject: { name: "maren" }, label: "home", value: "The reef" });
  add({ type: "relationship", at: 4, subject: { name: "Maren" }, object: { name: "Tidewardens", kind: "faction" }, label: "member of" });
  add({ type: "name", at: 5, subject: { name: "Maren" }, value: "Captain Vell", main: true });
  add({ type: "fact", at: 6, subject: { name: "Captain Vell" }, basis: "theory", value: "She sank it herself" });
  const moved = add({ type: "fact", at: 7.5, subject: { name: "Maren" }, label: "home", value: "The harbour", replaces: { target_id: home.id, mode: "changed" } });
  const names = (n) => look(recordsOf(all), 10, n).entries.map((e) => [e.name, e.aliases.length, e.facts.map((f) => f.value).join()]);
  assert.deepEqual([names(1), names(2), names(4), names(7.5)], [[], [["Maren", 0, "A diver"]], [["Maren", 0, "A diver,The reef"], ["Tidewardens", 0, ""]], [["Captain Vell", 1, "A diver,The harbour"], ["Tidewardens", 0, ""]]]);
  assert.deepEqual(through(all), all);
  assert.equal(withdraw(all.knowledge, home.id).changed[0].id, moved.id);  // Nothing is left pointing at it.
  assert.throws(() => withdraw(all.knowledge, all.knowledge[1].id), /first name/);
  assert.equal(withdraw(all.knowledge, all.knowledge[0].id).removed.length, 8);  // Everything about her, but not the wardens.
});

test("writing something down cannot reveal or break anything", () => {
  const mine = apply(empty, bring(empty, world(12))), refuse = (input, why) => assert.throws(() => write(mine, input), why);
  refuse({ type: "fact", at: 13, subject: { id: 1 }, value: "x" }, /already read/);
  refuse({ type: "fact", at: 1, subject: { id: 1 }, value: "x" }, /not met Corin yet/);
  refuse({ type: "fact", at: 1, subject: { name: "corin", kind: "character" }, value: "x" }, /do not know/);
  refuse({ type: "fact", at: 5, subject: { name: "New" }, value: "x" }, /is new/);
  refuse({ type: "fact", at: 5, subject: { id: 1 }, basis: "theory", value: "x", replaces: { target_id: 3, mode: "changed" } }, /guess cannot/);
  refuse({ type: "fact", at: 5, subject: { id: 1 }, value: "x", replaces: { target_id: 4, mode: "changed" } }, /not known yet/);
  refuse({ type: "identity", at: 9, subject: { id: 1 }, object: { name: "The Heron" } }, /same entry/);
  // With less read, the same words must not depend on what is hidden.
  const early = apply(empty, bring(empty, world(5))), made = write(early, { type: "fact", at: 5, subject: { name: "Prince", kind: "character" }, value: "x" });
  assert.equal(made[0].type, "entity");
  // Before the reveal, a note about the Heron is about the Heron.
  assert.equal(write(mine, { type: "fact", at: 5, subject: { name: "The Heron" }, value: "Tall" })[0].subject_id, 2);
});

test("damaged story records are refused with the whole file", () => {
  const all = apply(empty, bring(empty, world()));
  all.knowledge = write(all, { type: "relationship", at: 5, subject: { id: 1 }, object: { name: "Ilse", kind: "character" }, label: "knows" });
  assert.deepEqual(through(all), all);
  const bad = [(k) => { k[2].subject_id = 99; }, (k) => { k[2].object_id = "nobody"; }, (k) => { k[2].links = [{ target_id: 99, mode: "changed" }]; }, (k) => { k[2].kind = "fact"; }, (k) => { k[2].predicate = ""; },
    (k) => { k[0].kind = "constructor"; }, (k) => { k[2].basis = "x"; }, (k) => { k[2].known_from = -1; }, (k) => { k[2].unit = "page"; }, (k) => { k[2].titleId = "x"; }, (k) => { k[1].basis = "theory"; }];
  for (const change of bad) { const copy = structuredClone(all); change(copy.knowledge); assert.throws(() => through(copy), /damaged/, String(change)); }
  // A record of one story cannot point into another.
  const two = structuredClone(all), other = serial();
  two.titles.push(other);
  two.knowledge.push({ ...two.knowledge[2], id: "far", titleId: other.id });
  assert.throws(() => through(two), /damaged/);
  for (const change of [(w) => { w.id = "x"; }, (w) => { w.document.tables.entities[0].kind = "x"; }]) { const copy = structuredClone(all); change(copy.worlds[0]); assert.throws(() => through(copy), /damaged/); }
});
