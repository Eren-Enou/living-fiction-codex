// Prompts, suggestions, discussions and corrections on the phone, without a browser.
import assert from "node:assert/strict";
import { test } from "node:test";
import { exportDocument, merge, planWorld, readFile } from "../phone/backup.js";
import { MAX_REPLY, Refused, clean, extractionPrompt, noHandles, parse } from "../phone/extraction.js";
import { compose, findEntry, gather, joining, look, redate, withdraw } from "../phone/knowledge.js";
import { newEntry, newTitle } from "../phone/model.js";
import { accept, alike, check, indexOf, readAnswer, takeBack, withNeeds } from "../phone/review.js";
import { TOPICS, discussionPrompt, entriesBy, sections } from "../phone/talk.js";
import { worldFor } from "../phone/transfer.js";

const NOW = new Date("2026-05-10T12:00:00Z"), title = newTitle({ title: "The Glass Orchard", author: "S. Vale", position: { volume: null, chapter: 20, page: null } }, NOW);
let count = 0;
const later = () => new Date(NOW.getTime() + ++count * 60_000), newId = () => `k${++count}`, ctx = () => ({ titleId: title.id, unit: "chapter", newId, now: later() });
const write = (added, input, progress = 20) => [...added, ...compose(input, { records: gather(null, added), progress, where: (n) => `Ch. ${n}`, ...ctx() })];
const at = (added, n, progress = 20) => look(gather(null, added), progress, n);

// Every text says when it is learned, so that a leak can be recognised anywhere.
function story() {
  let k = [];
  k = write(k, { type: "fact", at: 1, subject: { name: "Maren zq1z", kind: "character" }, value: "A diver zq1z" });
  k = write(k, { type: "fact", at: 3, subject: { name: "Who sank the ferry zq3z", kind: "mystery" }, value: "Nobody saw zq3z" });
  k = write(k, { type: "relationship", at: 5, subject: { name: "Maren zq1z" }, object: { name: "Tidewardens zq5z", kind: "faction" }, label: "hunted by zq5z" });
  k = write(k, { type: "fact", at: 6, subject: { name: "Maren zq1z" }, basis: "theory", value: "She did it zq6z" });
  k = write(k, { type: "name", at: 9, subject: { name: "Maren zq1z" }, value: "The Warden zq9z", main: true });
  k = write(k, { type: "fact", at: 12, subject: { name: "Who sank the ferry zq3z" }, label: "resolution", value: "The wardens zq12z" });
  return k;
}
const spoils = (text, n) => { for (const [, c] of text.matchAll(/zq(\d+)z/g)) assert.ok(Number(c) <= n, `chapter ${c} shows at ${n}: ${text.slice(0, 200)}`); };
const journal = [2, 7, 15].map((n) => newEntry({ titleId: title.id, body: `Wondered zq${n}z`, position: { volume: null, chapter: n, page: null }, unit: "chapter" }, NOW));
const discussions = [2, 6, 14].map((n) => ({ id: `d${n}`, titleId: title.id, unit: "chapter", at: n, kind: "exchange", topic: "theories", question: `Why zq${n}z?`, body: `Because zq${n}z`, entry_id: null, parent: null, createdAt: NOW.toISOString(), updatedAt: NOW.toISOString() }));

test("no prompt holds anything from later chapters, whatever is chosen", () => {
  const k = story();
  let seen = 0;
  for (let n = 0; n <= 20; n++) for (const topic of Object.keys(TOPICS)) for (const words of ["", "Maren, the Warden and zq12z"]) {
    const view = at(k, n), parts = sections({ view, unit: "chapter", topic, words, about: view.entries[0] ?? null, journal, discussions, follow: "d14" });
    for (const s of parts) for (const i of s.items) { i.on = true; spoils(i.name, n); seen++; }
    const text = discussionPrompt({ title: title.title, author: title.author, unit: "chapter", view, topic, words: "", about: null, parts });
    spoils(text, n);
    assert.ok(text.includes("The Glass Orchard") && text.includes("S. Vale") && text.includes("NO SPOILERS") && (n === 0 || text.includes(`have not read past chapter ${n}.`)));
    spoils(extractionPrompt({ title: title.title, unit: "chapter", at: n, view, material: "Maren and the ferry", handles: noHandles() }).prompt, n);
  }
  assert.ok(seen > 500);
});

test("journal entries and discussions are added only when chosen", () => {
  const view = at(story(), 20), make = (more = {}) => sections({ view, unit: "chapter", topic: "refresh", words: "", about: null, journal, discussions, ...more }), on = (parts, key) => parts.find((s) => s.key === key).items.filter((i) => i.on).map((i) => i.id);
  assert.deepEqual([on(make(), "journal"), on(make(), "discussions")], [[], []]);
  assert.deepEqual(on(make({ picked: { [`j:${journal[0].id}`]: true } }), "journal"), [`j:${journal[0].id}`]);
  assert.deepEqual(on(make({ follow: "d6" }), "discussions"), ["s:d6"]);
  // One that does not say where it belongs cannot be placed, so it is not offered.
  assert.deepEqual(entriesBy([newEntry({ body: "x" }, NOW), { ...journal[0], position: { volume: 2, chapter: null, page: null } }], "chapter", 20), []);
});

const answerOf = (chapter, more) => JSON.stringify({ format: "codex-proposals", version: 1, fiction: "The Glass Orchard", chapter, ...more });
const full = (n) => ({ entities: [{ key: "ilse", kind: "character", name: "Ilse", description: "A smith", quote: "Ilse struck" }], relationships: [{ key: "tie", from: "ilse", label: "sister of", to: n, basis: "narrative" }], facts: [{ key: "guess", entry: "Ilse", label: "secret", text: "Knows more", basis: "theory" }] });
const batchOf = (k, n, more = full) => {
  const { handles, prompt } = extractionPrompt({ title: title.title, unit: "chapter", at: n, view: at(k, n), material: "Maren met Ilse", handles: noHandles() }), number = handles.entries.find(([, id]) => id === k[0].id)[0];
  assert.ok(prompt.includes(`"id":${number}`) && !prompt.includes(k[0].id));
  return { handles, ...readAnswer(`Here you go:\n\`\`\`json\n${answerOf(n, more(number))}\n\`\`\``, { title: title.title, unit: "chapter", at: n, view: at(k, n), handles }) };
};
const judged = (items, k, n, from = n) => check(items, indexOf(at(k, n)), indexOf(at(k, from)), "chapter");

test("what an assistant suggests is knowledge only once accepted, and never as checked", () => {
  const k = story(), { items } = batchOf(k, 7), before = JSON.stringify(at(k, 20).entries);
  assert.deepEqual(judged(items, k, 7).map((p) => [p.key, p.ready, p.needs]), [["ilse", true, []], ["guess", true, ["ilse"]], ["tie", true, ["ilse"]]]);
  assert.throws(() => accept(items, ["tie"], at(k, 7), ctx()), (p) => /depends on Ilse/.test(p.details[0]));
  assert.equal(JSON.stringify(at(k, 20).entries), before);
  const keys = withNeeds(judged(items, k, 7), ["tie"]), { made, items: next } = accept(items, keys, at(k, 7), ctx()), all = [...k, ...made];
  assert.deepEqual(next.map((p) => p.state), ["accepted", "pending", "accepted"]);
  assert.equal(at(all, 6).entries.some((e) => e.name === "Ilse"), false);
  const ilse = at(all, 7).entries.find((e) => e.name === "Ilse");
  assert.deepEqual([...new Set(ilse.history.map((a) => [a.status, a.ai].join()))], ["unverified,true"]);
  assert.equal(ilse.history.find((a) => a.kind === "relationship").object_id, k[0].id);
  // Marked as checked by the reader, and only then.
  assert.equal(at(all.map((r) => ({ ...r, ...(r.origin && { checked: true }) })), 7).entries.find((e) => e.name === "Ilse").history[0].status, "verified");
  assert.throws(() => accept(next, ["tie"], at(all, 7), ctx()), /already been decided/);
  // Taking it back leaves nothing, but not while something else stands on it.
  assert.throws(() => takeBack(next, "ilse", all), /rely on this/);
  const first = takeBack(next, "tie", all), rest = all.filter((r) => !first.removed.includes(r)), second = takeBack(first.items, "ilse", rest);
  assert.deepEqual(rest.filter((r) => !second.removed.includes(r)), k);
  assert.throws(() => takeBack(next, "tie", all.map((r) => (r.origin ? { ...r, checked: true } : r))), /Delete it in the codex/);
});

test("an answer cannot point at, or reveal, what is not known yet", () => {
  const k = story(), handles = { entries: [], records: [] }, bring = (n, more) => () => readAnswer(answerOf(n, more), { title: title.title, unit: "chapter", at: n, view: at(k, n), handles });
  const hidden = { handles: { entries: [[9, k.find((r) => r.kind === "faction").id]], records: [] } }, fact = (entry) => ({ facts: [{ entry, label: "x", text: "y", basis: "narrative" }] });
  const message = (run) => { try { run(); } catch (p) { return JSON.stringify([p.message, p.details]); } return assert.fail("accepted"); };
  // Hidden and never existed give the same answer.
  assert.equal(message(() => readAnswer(answerOf(4, fact(9)), { title: title.title, unit: "chapter", at: 4, view: at(k, 4), ...hidden })), message(bring(4, fact(9))));
  const found = judged(bring(4, { entities: [{ key: "t", kind: "faction", name: "Tidewardens zq5z" }] })().items, k, 4);
  assert.deepEqual(found[0].warnings, []);  // Seen from chapter 4, there is no such group to warn about.
  assert.equal(judged(found, k, 4, 20)[0].warnings.length, 1);
  assert.equal(judged(found, k, 4, 20)[0].duplicates[0].usable, false);
});

test("untrusted answers are refused whole", () => {
  const read = (raw, n = 5) => parse(raw, title.title, "chapter", n), good = answerOf(5, full("Maren"));
  assert.equal(read(good).records.length, 3);
  assert.equal(read(`Sure {like this}: ${good} Hope that helps }`).records.length, 3);
  assert.equal(parse(answerOf(10.5, full("Maren")), "the glass orchard!", "chapter", 10.5).records[0].data.known_from, 10.5);
  const bad = ["", "no", good.slice(0, -30), "[]", "{}", "{".repeat(50_000), "[".repeat(1e5), answerOf(6, full(1)), answerOf("5", full(1)), good.replace("Glass", "Iron"), good.replace('"version":1', '"version":2'), good.replace("codex-proposals", "x"), "x".repeat(MAX_REPLY + 1), answerOf(5, {}),
    answerOf(5, { entities: "x" }), answerOf(5, { entities: [5] }), answerOf(5, { entities: [null] }), answerOf(5, { entities: [{ key: "a", kind: "constructor", name: "x" }] }), answerOf(5, { entities: [{ key: "a", kind: "item", name: { a: 1 } }] }), answerOf(5, { entities: [{ key: "a", kind: "item", name: "x".repeat(4001) }] }),
    answerOf(5, { facts: [{ entry: -1, label: "a", text: "b", basis: "narrative" }] }), answerOf(5, { facts: [{ entry: "a", label: "a", text: "b", basis: "verified" }] }), answerOf(5, { facts: [{ entry: "a", label: "a", text: "b", basis: "narrative", replaces: [{ record: 1, how: "deleted" }] }] }),
    answerOf(5, { names: Array.from({ length: 501 }, () => ({ entry: "a", name: "b" })) }), answerOf(5, { entities: [{ key: "a", kind: "item", name: "x" }, { key: "a", kind: "item", name: "y" }] })];
  for (const raw of bad) assert.throws(() => read(raw), Refused, raw.slice(0, 120));
  // Each limit is our own, and refuses before the browser has to cope.
  const why = (raw) => { try { read(raw); } catch (p) { return p.message; } return "accepted"; };
  assert.match(why('{"a": '.repeat(5000)), /nested too deeply/);
  assert.match(why(`${good}${" ".repeat(MAX_REPLY)}`), /too long/);
  const sneaky = read(answerOf(5, { __proto__x: 1, entities: [{ key: "__proto__", kind: "item", name: "Lamp", status: "verified", known_from: 1, origin: "reader" }] }));
  assert.deepEqual([sneaky.records[0].data.known_from, sneaky.ignored.length, {}.kind], [5, 4, undefined]);
  const started = Date.now(), many = answerOf(5, { entities: Array.from({ length: 500 }, (_, i) => ({ key: `k${i}`, kind: "item", name: `Thing number ${i}`, description: "d".repeat(3000) })) });
  assert.equal(judged(readAnswer(many, { title: title.title, unit: "chapter", at: 5, view: at(story(), 5), handles: noHandles() }).items, story(), 5).length, 500);
  assert.ok(Date.now() - started < 8000, "a very long answer is read in reasonable time");
  for (const [kind, data] of [["fact", {}], ["fact", null], ["x", { known_from: 1, subject: { id: 1 } }], ["name", { known_from: 9, subject: { id: 1 }, predicate: "alias", value: "x" }], ["entity", { known_from: 1, kind: "item", name: "x", existing: {} }]]) assert.throws(() => clean(kind, data, 5));
});

test("a wrong guess can be put right before it is added", () => {
  const k = story(), more = () => ({ entities: [{ key: "m", kind: "character", name: "Maren", description: "Fast" }], facts: [{ entry: "m", label: "home", text: "The reef", basis: "narrative" }, { entry: "Nobody", label: "a", text: "b", basis: "narrative" }] }), { items } = batchOf(k, 7, more);
  const [m, home, nobody] = judged(items, k, 7);
  assert.deepEqual([m.duplicates[0].id, m.ready, home.ready, nobody.problems], [k[0].id, false, false, ["Choose which entry “Nobody” means."]]);
  const settled = items.map((p) => (p.key === "m" ? { ...p, data: { ...p.data, existing: k[0].id } } : p)), { made } = accept(settled, ["m", home.key], at(k, 7), ctx());
  assert.deepEqual(made.map((r) => [r.kind, r.predicate, r.value, r.subject_id === k[0].id]), [["name", "alias", "Maren", true], ["fact", "description", "Fast", true], ["fact", "home", "The reef", true]]);
});

test("a replacement cannot be dated before what it replaces", () => {
  const k = story(), tie = k.find((r) => r.kind === "relationship"), item = (known_from) => ({ key: "f", kind: "fact", state: "pending", made: null, also: [], data: { known_from, subject: { id: k[0].id }, predicate: "standing", value: "Forgiven", basis: "narrative", quote: "", links: [{ record: tie.id, mode: "changed" }] } });
  assert.deepEqual([judged([item(4)], k, 7)[0].problems, judged([item(5)], k, 7)[0].problems], [["This is dated before the record it replaces."], []]);
  assert.throws(() => accept([item(4)], ["f"], at(k, 7), ctx()), Refused);
});

test("the point of a phone record can be corrected", () => {
  let k = story();
  const change = (id, n) => { const moved = redate(k, at(k, 20), id, n, 20, later()); return k.map((r) => moved.find((m) => m.id === r.id) ?? r); }, hunted = k.find((r) => r.kind === "relationship"), wardens = k.find((r) => r.kind === "faction");
  assert.throws(() => change(hunted.id, 4), /not met Tidewardens/);
  assert.throws(() => change(hunted.id, 21), /already read/);
  k = change(hunted.id, 8);
  assert.deepEqual([at(k, 7).relationships.length, at(k, 8).relationships.length], [0, 1]);
  k = change(wardens.id, 10);  // Met later than thought: nothing about them can be known before.
  assert.deepEqual([at(k, 9).entries.some((e) => e.id === wardens.id), at(k, 9).relationships.length, at(k, 10).relationships.length], [false, 0, 1]);
  assert.deepEqual(redate(k, at(k, 20), k[1].id, 0, 20, later()).map((r) => r.introduced_in ?? r.known_from), [0, 0, 0]);  // Her first name, the entry, and what was learned then.
  k = write(k, { type: "fact", at: 14, subject: { id: k[0].id }, label: "work", value: "Smith", replaces: { target_id: k[2].id, mode: "changed" } });
  assert.throws(() => redate(k, at(k, 20), k.at(-1).id, 0.5, 20, later()), /not met/);
  assert.throws(() => redate(k, at(k, 20), k[2].id, 15, 20, later()), /before the one it replaces/);
});

test("merging a duplicate changes no record, and reveals stay reveals", () => {
  let k = write(story(), { type: "fact", at: 11, subject: { name: "Marren", kind: "character" }, label: "home", value: "The reef" });
  const twin = k.at(-1).subject_id, made = joining(at(k, 20), twin, k[0].id, ctx()), merged = [...k, made];
  assert.deepEqual([at(merged, 20).entries.length, findEntry(at(merged, 20), twin).id, at(merged, 11).duplicates[0].name], [at(k, 20).entries.length - 1, k[0].id, "Marren"]);
  assert.equal(at(merged, 10).duplicates.length, 0);
  for (let n = 0; n < 11; n++) assert.deepEqual(at(merged, n).entries, at(k, n).entries);
  assert.deepEqual(withdraw(merged, made.id).removed, [made]);
  assert.throws(() => joining(at(merged, 20), twin, k[0].id, ctx()), /already the same/);
  k = write(k, { type: "identity", at: 13, subject: { name: "Marren" }, object: { id: k[0].id } });
  assert.throws(() => joining(at(k, 12), twin, "nobody", ctx()), /already met/);
  assert.throws(() => joining(at(k, 20), twin, k[0].id, ctx()), /already the same/);
  const doubt = write(story(), { type: "identity", at: 13, subject: { name: "Vell", kind: "character" }, object: { name: "Maren zq1z" }, basis: "theory" });
  const vell = doubt.find((r) => r.value === "Vell").subject_id;
  assert.throws(() => joining(at(doubt, 20), vell, doubt[0].id, ctx()), /show that from the start/);
  // Several merges in a row end at one entry, also in a circle.
  const loop = [...merged, { ...made, id: "x", gone_id: k[0].id, kept_id: twin, createdAt: later().toISOString() }];
  assert.equal(at(loop, 20).entries.length, at(merged, 20).entries.length);
});

const library = () => {
  const knowledge = story(), { items, handles, fingerprint } = batchOf(knowledge, 7), { made, items: next } = accept(items, ["ilse"], at(knowledge, 7), ctx()), stamp = NOW.toISOString();
  return { titles: [title], sessions: [], journal, worlds: [], knowledge: [...knowledge, ...made, joining(at(knowledge, 20), knowledge[0].id, knowledge.find((r) => r.kind === "faction").id, ctx())], discussions,
    presets: [{ id: "p1", topic: "theories", text: "What would falsify this?", createdAt: stamp, updatedAt: stamp }], tastes: [{ id: "cosy", name: "Cosy", kind: "mood", stance: "like", createdAt: stamp, updatedAt: stamp }], deleted: [{ id: "journal:gone", deletedAt: stamp }],
    batches: [{ id: "b1", titleId: title.id, unit: "chapter", at: 7, material: "Maren met Ilse", fingerprint, handles, items: next, createdAt: stamp, updatedAt: stamp }] };
};
const none = Object.fromEntries(Object.keys(library()).map((s) => [s, []])), through = (all) => readFile(JSON.stringify(exportDocument(all, NOW))).records;

test("export and import keep discussions, suggestions and merges, and refuse damaged ones", () => {
  const all = library();
  assert.deepEqual(through(all), all);
  assert.deepEqual(merge(none, through(all)).puts, all);
  assert.deepEqual(merge(all, through(all)).puts, none);
  const bad = [(f) => { f.discussions[0].at = -1; }, (f) => { f.discussions[0].topic = "toString"; }, (f) => { f.discussions[0].titleId = "x"; }, (f) => { f.discussions[0].body = 5; }, (f) => { f.batches[0].items[0].state = "verified"; }, (f) => { f.batches[0].items[0].made = null; },
    (f) => { f.batches[0].items[1].data.known_from = 8; }, (f) => { f.batches[0].items[1].data.basis = "x"; }, (f) => { f.batches[0].items.push(f.batches[0].items[0]); }, (f) => { f.batches[0].handles.entries = [["1", "x"]]; }, (f) => { f.batches[0].handles = null; },
    (f) => { f.knowledge.at(-1).gone_id = "nobody"; }, (f) => { f.knowledge.at(-1).kept_id = f.knowledge.at(-1).gone_id; }, (f) => { f.knowledge.at(-2).checked = "yes"; }];
  for (const change of bad) { const copy = structuredClone(all); change(copy); assert.throws(() => through(copy), /damaged/, String(change)); }
  const cut = exportDocument(all, NOW);
  delete cut.batches;
  assert.throws(() => readFile(JSON.stringify(cut)), /damaged/);
  const old = JSON.parse(JSON.stringify(exportDocument({ ...all, knowledge: story() }, NOW)));
  old.version = 2; delete old.discussions; delete old.batches; delete old.presets; delete old.deleted;
  assert.deepEqual([readFile(JSON.stringify(old)).records.discussions, readFile(JSON.stringify(old)).records.batches], [[], []]);
});

test("a story sent to the desktop is not doubled when it comes back", () => {
  const all = { ...library(), knowledge: story() }, file = worldFor(title, null, all.knowledge, gather(null, all.knowledge), journal, title.id), plan = planWorld({ ...all }, file, NOW);
  assert.deepEqual([plan.puts.worlds, plan.puts.knowledge, plan.notes.length], [[], [], 1]);
  assert.throws(() => worldFor({ ...title, unit: "page" }, null, [], gather(null, []), [], ""), /counts chapters/);
});

test("names that look alike are found as the desktop finds them", () => {
  assert.deepEqual([alike("corin halloran", "corin haloran", 0.86), alike("abcd", "bcda", 0.75), alike("abcd", "dcba", 0.3), alike("", "", 1), alike("a", "", 0.1)], [true, true, false, true, false]);
});
