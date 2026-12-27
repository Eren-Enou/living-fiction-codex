import assert from "node:assert/strict";
import { test } from "node:test";
import { FORMAT, exportDocument, merge, readFile, webLink } from "../phone/backup.js";
import { advance, arrange, at, calendar, caughtUp, dayOf, lastRead, milestones, newEntry, newTitle, place, readNumber, remaining, setStatus, step, totals } from "../phone/model.js";

const NOW = new Date("2026-05-10T12:00:00Z"), later = (minutes) => new Date(NOW.getTime() + minutes * 60_000);
const serial = (more) => newTitle({ title: "The Glass Orchard", position: { volume: null, chapter: 10, page: null }, ...more }, NOW);
const read = (title, to, sessions, now) => {
  const r = advance(title, { [title.unit]: to }, sessions, now);
  const rest = sessions.filter((s) => s.id !== r.session?.id && s.id !== r.removed);
  return { title: r.title, sessions: r.session ? [...rest, r.session] : rest };
};
const empty = { titles: [], sessions: [], journal: [], worlds: [] };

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
const through = (records) => readFile(JSON.stringify(exportDocument(records, NOW)));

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
    (f) => { f.journal[0].createdAt = "soon"; }, (f) => { delete f.sessions; }, (f) => { f.titles.push(f.titles[0]); }, (f) => { f.titles[0] = 5; }, (f) => { f.version = 2; }, (f) => { f.format = "x"; }];
  for (const change of bad) { const f = good(); change(f); assert.throws(() => readFile(JSON.stringify(f)), Error, String(change)); }
  for (const text of ["", "null", "5", JSON.stringify(good()).slice(0, 80)]) assert.throws(() => readFile(text), /not a Codex file/);
  const extra = good(); extra.titles[0].surprise = 1;
  assert.ok(!("surprise" in readFile(JSON.stringify(extra)).titles[0]));
  assert.equal(good().format, FORMAT);
});

test("links are web addresses", () => {
  assert.equal(webLink(" royalroad.com/fiction/1 "), "https://royalroad.com/fiction/1");
  assert.equal(webLink(""), "");
  for (const l of ["javascript:x", "data:text/html,x", "http://"]) assert.throws(() => webLink(l));
});

const world = (chapter = 12) => ({ format: "codex-world", version: 1, fiction: { title: "Lantern Road", author: "S", cover_url: "", source_url: "", status: "reading", current_chapter: chapter },
  tables: { notes: [{ id: 3, entity_id: null, chapter: 5, body: "Hm.", created_at: "2026-01-03T00:00:00Z" }],
    reading_sessions: [{ from_chapter: 0, to_chapter: 11, read_at: "2026-01-01T00:00:00Z" }, { from_chapter: 11, to_chapter: chapter, read_at: "2026-01-02T00:00:00Z" }] } });

test("a desktop world becomes a title, and coming again does not double it", () => {
  const first = readFile(JSON.stringify(world())), { puts } = merge(empty, first);
  assert.deepEqual([puts.titles[0].title, at(puts.titles[0]), puts.sessions.length, puts.journal[0].body], ["Lantern Road", 12, 2, "Hm."]);
  assert.deepEqual(puts.worlds[0].document, world());  // Kept whole.
  assert.deepEqual(merge(puts, readFile(JSON.stringify(world()))).puts, empty);
  assert.deepEqual(through(puts), puts);
  const moved = { ...puts, titles: [{ ...puts.titles[0], position: { chapter: 20 }, updatedAt: NOW.toISOString() }] };
  assert.deepEqual(merge(moved, first).puts.titles, []);  // Progress made on the phone stays.
  assert.ok(readFile(JSON.stringify(world(400))).sessions[1].setup);  // Setting progress is not reading.
  const broken = world(); broken.tables.notes[0].body = 5;
  assert.throws(() => readFile(JSON.stringify(broken)), /damaged/);
});
