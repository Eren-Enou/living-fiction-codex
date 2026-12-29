// What the app concludes about a reader, and what it must not conclude. All stories are made up.
import assert from "node:assert/strict";
import { test } from "node:test";
import { ALL, exportDocument, merge, planWorld, readFile } from "../phone/backup.js";
import { DEMO, demoRecords } from "../phone/demo.js";
import story from "../phone/demo-story.js";
import { OPEN, discoveryRequest, fit, likenesses, material, missing, passes, rankPlanned, readIdeas, revisit, size, unknown, verdict } from "../phone/discover.js";
import { advance, arrange, newEntry, newTitle, setStatus, unsettle } from "../phone/model.js";
import { addTag, because, hints, profile, ratings, reason, shared, suggest, tasteId, vocabulary, withDetails, withReason } from "../phone/taste.js";

const day = (n) => new Date(Date.UTC(2026, 4, n)), empty = Object.fromEntries(ALL.map((s) => [s, []]));
let made = 0;
const story_ = (title, tags = [], more = {}) => ({ ...newTitle({ title, status: "completed", ...more }, day(++made % 28 + 1)), ...(tags.length && { tags: tags.map((t) => { const [kind, name] = t.includes(":") ? t.split(":") : ["genre", t]; return { kind, name }; }) }) });
const rate = (title, rating, n = 3, body = "") => newEntry({ titleId: title.id, kind: "review", rating, body }, day(n));
const say = (name, stance, kind = "genre") => ({ id: tasteId(name), name, kind, stance, createdAt: day(1).toISOString(), updatedAt: day(1).toISOString() });
const of = (known, name) => known.tags.get(tasteId(name));

test("two rated stories that agree make a tendency, one does not", () => {
  const [a, b, c] = [story_("A", ["Fantasy", "mood:Dark"]), story_("B", ["fantasy"]), story_("C", ["Horror"])], journal = [rate(a, 5), rate(b, 4), rate(c, 1)], known = profile([a, b, c], journal, []);
  assert.deepEqual([of(known, "Fantasy").source, of(known, "Fantasy").stance, of(known, "FANTASY").liked.map((s) => s.title)], ["ratings", "like", ["A", "B"]]);
  assert.deepEqual([of(known, "Dark").source, of(known, "Dark").stance, of(known, "Horror").source], ["little", null, "little"]);
  assert.equal(because(of(known, "Fantasy")), "You rated A and B 4 or 5.");
  assert.equal(of(known, "Fantasy").common, false);
  assert.equal(of(profile([a, b, c], [rate(a, 5), rate(b, 4), rate(c, 5)], []), "Fantasy").common, true);
  assert.deepEqual(shared(known).map((e) => e.name), ["Fantasy"]);
});

test("ratings that disagree conclude nothing", () => {
  const t = ["A", "B", "C", "D"].map((n) => story_(n, ["War"])), stance = (...r) => of(profile(t, r.map((x, i) => rate(t[i], x)), []), "War");
  assert.deepEqual([stance(5, 5, 1).source, stance(5, 5, 1).stance], ["mixed", null]);
  assert.deepEqual([stance(5, 5, 5, 1).stance, stance(1, 2).stance, stance(1, 1, 1, 5).stance], ["like", "avoid", "avoid"]);
  assert.equal(stance(3, 3).stance, null);
  assert.equal(stance(4, 4, 3, 3).stance, null);
});

test("finishing, dropping, reading much or not at all is never an opinion", () => {
  const done = [1, 2, 3].map((n) => story_(`Done ${n}`, ["Mystery"], { position: { volume: null, chapter: 900, page: null } })), left = [1, 2, 3].map((n) => withReason(story_(`Left ${n}`, ["Romance"], { status: "dropped" }), "dropped", ["writing"], "", day(2)));
  const known = profile([...done, ...left], [], []);
  for (const name of ["Mystery", "Romance"]) assert.deepEqual([of(known, name).source, of(known, name).stance], ["little", null]);
  assert.match(hints(of(known, "Mystery")), /You finished .* did not rate them/);
  assert.match(hints(of(known, "Romance")), /You dropped .* to do with the story/);
  const planned = story_("Next", ["Mystery", "Romance"], { status: "planned" });
  assert.equal(verdict(fit(planned, profile([...done, ...left, planned], [], []))), "little");
  // Lack of time is not even a hint.
  assert.equal(hints(of(profile([withReason(story_("Busy", ["Horror"], { status: "dropped" }), "dropped", ["time"], "", day(2))], [], []), "Horror")), "");
  assert.match(missing([...done, ...left], known), /not enough to go on/);
});

test("what the reader says wins over their ratings, and can silence them", () => {
  const t = [story_("A", ["Fantasy"]), story_("B", ["Fantasy"])], journal = t.map((x) => rate(x, 5)), planned = story_("Next", ["Fantasy"], { status: "planned" });
  const as = (stance) => { const known = profile([...t, planned], journal, stance ? [say("fantasy", stance)] : []); return [of(known, "Fantasy").differs, verdict(fit(planned, known))]; };
  assert.deepEqual([as(null), as("avoid"), as("ignore"), as("like")], [[false, "for"], [true, "against"], [false, "little"], [false, "for"]]);
  assert.equal(of(profile([], [], [say("Cosy", "like", "mood")]), "cosy").stance, "like");  // Without any story.
});

test("only the newest rating of a story counts, and never the demo", () => {
  const a = story_("A", ["Fantasy"]), demo = { ...story_("Demo", ["Fantasy"]), id: DEMO };
  const journal = [rate(a, 1, 2), rate(a, 5, 9), rate(demo, 5), newEntry({ titleId: a.id, kind: "review", body: "no number" }, day(20))];
  assert.deepEqual([...ratings([a, demo], journal)], [[a.id, 5]]);
  const known = profile([a, demo], journal, []);
  assert.deepEqual([of(known, "Fantasy").stories, vocabulary([a, demo])[0].count, known.titles], [1, 1, 1]);
  const planned = { ...demo, status: "planned" }, paused = { ...demo, status: "paused" };
  assert.deepEqual([rankPlanned([planned], known), revisit([paused], known), likenesses(a, [demo], new Map([[DEMO, 5]]))], [[], [], []]);
  assert.ok(!JSON.stringify(material([a, planned], known)).includes("Demo"));
});

test("personal tags say nothing about taste", () => {
  const t = [story_("A", ["own:On my tablet"]), story_("B", ["own:On my tablet"])], known = profile(t, t.map((x) => rate(x, 5)), []);
  assert.deepEqual([known.all, known.tagged], [[], 0]);
  assert.match(missing(t, known), /none of them has tags/);
});

test("assistant filters only name public tags, even with stale filters or imported personal preferences", () => {
  const title = story_("Book", ["own:Private shelf", "Fantasy"]);
  const known = profile([title], [], [say("Private shelf", "like", "own")]);
  const chosen = material([title], known);
  const filter = { ...OPEN, tags: ["private shelf", "fantasy", "removed"] };
  const prompt = discoveryRequest({ chosen, filter, tags: vocabulary([title]) });
  assert.match(prompt, /IT SHOULD BE\n- Fantasy/);
  assert.doesNotMatch(prompt, /private shelf|removed/i);
  assert.deepEqual(chosen.tastes, []);
  const mixed = [story_("Earlier", ["Private shelf"], { createdAt: day(1).toISOString() }), title];
  const taste = profile(mixed, [], [say("Private shelf", "like")]);
  const request = discoveryRequest({ chosen: material(mixed, taste), filter, tags: vocabulary(mixed) });
  assert.doesNotMatch(request, /private shelf/i);
});

test("tied reviews use the first review in journal order", () => {
  const title = story_("Book"), journal = [rate(title, 5), rate(title, 1)];
  assert.equal(ratings([title], journal).get(title.id), 5);
});

test("planned stories come in an order that can be explained", () => {
  const liked = [story_("A", ["Fantasy", "trope:Slow burn"]), story_("B", ["Fantasy", "trope:Slow burn"])], bad = [story_("C", ["Horror"]), story_("D", ["Horror"])];
  const next = (name, ...tags) => story_(name, tags, { status: "planned" }), planned = [next("Untagged"), next("Scary", "Horror"), next("Both", "Fantasy", "Horror"), next("Guess", "Fantasy"), next("Said", "mood:Cosy"), next("Twin", "Fantasy", "Slow burn")];
  const all = [...liked, ...bad, ...planned], known = profile(all, [...liked.map((x) => rate(x, 5)), ...bad.map((x) => rate(x, 1))], [say("Cosy", "like", "mood")]), ranked = rankPlanned(all, known);
  assert.deepEqual(ranked.map((r) => [r.title.title, r.verdict]), [["Said", "for"], ["Twin", "for"], ["Guess", "for"], ["Both", "both"], ["Untagged", "little"], ["Scary", "against"]]);
  assert.deepEqual(ranked[1].like.map((l) => [l.title, l.tags]), [["A", ["Fantasy", "Slow burn"]], ["B", ["Fantasy", "Slow burn"]]]);
  assert.deepEqual(ranked[2].like, []);  // One shared genre is not a likeness.
  assert.equal(ranked[2].pros[0].why, "You rated A and B 4 or 5.");
  assert.equal(missing(all, known), null);
  assert.ok(!/\d+ ?%|score|confiden/i.test(JSON.stringify(ranked)));
});

test("paused stories say why they may be worth another look, from what was recorded only", () => {
  const p = (name, more) => story_(name, [], { status: "paused", ...more }), a = withReason(p("Good", { length: 60, position: { volume: null, chapter: 40, page: null } }), "paused", ["time"], "secret note", day(2)), b = withReason(p("Tired"), "paused", ["interest"], "", day(2)), c = p("Silent");
  const found = revisit([c, b, a], profile([a, b, c], [rate(a, 5)], []));
  assert.deepEqual(found.map((r) => [r.title.title, r.verdict]), [["Good", "for"], ["Silent", "little"], ["Tired", "against"]]);
  assert.deepEqual(found[0].pros, ["You rated it 5 of 5.", "Why you paused: no time.", "20 chapters to read, by the latest release you entered."]);
  assert.deepEqual([found[1].pros, found[1].cons], [[], []]);
});

test("filters combine, and say what they cannot know", () => {
  const a = story_("A", ["Fantasy", "mood:Dark"], { length: 40, ongoing: false }), b = story_("B", ["Fantasy"], { length: 400 }), c = story_("C", ["Fantasy"], { format: "book", unit: "page", length: 300 }), d = story_("D", ["Fantasy"]);
  const all = [a, b, c, d], names = (f, rated) => all.filter((t) => passes(t, { ...OPEN, ...f }, rated)).map((t) => t.title).join("");
  assert.deepEqual([names({ tags: ["fantasy"] }), names({ tags: ["fantasy", "dark"] }), names({ format: "book" }), names({ released: "complete" }), names({ length: "medium" }), names({ rating: "4" }, new Map([[a.id, 5], [b.id, 3]])), names({ rating: "none" }, new Map([[a.id, 5]]))], ["ABCD", "A", "C", "A", "C", "A", "BCD"]);
  assert.deepEqual([all.map(size), unknown(all, { ...OPEN, length: "long" })], [["short", "long", "medium", null], 1]);
  const idea = { ...a, unsure: true };  // Nobody has said whether it is complete.
  for (const released of ["complete", "ongoing"]) assert.deepEqual([passes(idea, { ...OPEN, released }), unknown([idea], { ...OPEN, released })], [false, 1]);
  assert.deepEqual([unknown([idea], OPEN), unknown([idea], { ...OPEN, released: "complete", length: "long" }), unknown([idea], { ...OPEN, length: "short" })], [0, 0, 0]);
  assert.deepEqual(arrange(all, [], { sort: "rating", rated: new Map([[c.id, 5], [b.id, 2]]) }).map((t) => t.title).join(""), "CBAD");
  assert.deepEqual(arrange(all, [], { sort: "length" }).map((t) => t.title).join(""), "ABCD");
  assert.deepEqual(arrange(all, [], { query: "dark" }).map((t) => t.title), ["A"]);
});

test("a tag is one tag, however it is written", () => {
  const tags = addTag(addTag([], "genre", "  Science   fiction "), "theme", "science FICTION");
  assert.deepEqual(tags, [{ kind: "genre", name: "Science fiction" }]);
  for (const bad of ["", "  ", "x".repeat(61)]) assert.throws(() => addTag([], "genre", bad));
  const all = [story_("A", ["Weird west"]), story_("B", ["weird west", "trope:Heist"])];
  assert.deepEqual(vocabulary(all).map((t) => [t.name, t.count]), [["Weird west", 2], ["Heist", 1]]);
  assert.equal(suggest(all, "genre", "", [])[0].name, "Weird west");
  assert.deepEqual(suggest(all, "genre", "hei", []).map((t) => [t.kind, t.name]), [["trope", "Heist"]]);
  assert.ok(!suggest(all, "genre", "", [{ kind: "genre", name: "Fantasy" }]).some((t) => t.name === "Fantasy"));
});

test("a reason belongs to its pause, and undoing brings it back without losing what came after", () => {
  const paused = withReason(story_("A", [], { status: "paused" }), "paused", ["time"], "", day(2)), on = advance(paused, { chapter: 1 }, [], day(3)).title;
  assert.deepEqual([on.status, reason(on, "paused"), on.reasons[0].past], ["reading", null, true]);
  const again = withReason(setStatus(on, "paused", day(4)), "paused", ["interest"], "", day(5));
  assert.deepEqual([again.reasons.length, reason(again, "paused").picks], [2, ["interest"]]);
  const later = withReason(on, "start", ["premise"], "", day(6)), back = unsettle(later, paused);
  assert.deepEqual([reason(back, "paused").picks, reason(back, "start").picks], [["time"], ["premise"]]);
  assert.equal("reasons" in withReason(paused, "paused", [], " ", day(3)), false);
});

test("the text for an assistant holds what was chosen and nothing that could give a story away", () => {
  const secret = "SECRET-ENDING", liked = withReason(story_("Loved", ["Fantasy", `own:${secret}`], { author: "Ann", position: { volume: null, chapter: 777, page: null } }), "start", ["premise"], secret, day(2));
  const left = withReason(story_("Left", ["Horror"], { status: "dropped" }), "dropped", ["pace"], secret, day(2)), journal = [rate(liked, 5, 3, secret), newEntry({ titleId: liked.id, kind: "theory", body: secret }, day(4)), rate(left, 1, 3, secret)];
  const known = profile([liked, left], journal, [say("Cosy", "like", "mood"), say("Gore", "avoid"), say("Odd", "ignore")]), all = material([liked, left], known), full = discoveryRequest({ chosen: all, scores: true, wish: "Short\nplease", filter: { ...OPEN, released: "complete" } });
  assert.ok(!full.includes(secret) && !full.includes("777"));
  for (const words of ["Loved by Ann (5 of 5)", "Left (1 of 5)", "Left: the pace", "Likes: Cosy (mood, I said so)", "Avoids: Gore", "Short\nplease", "- Complete", "No spoilers. Do not reveal", "Suggest only stories you are sure exist", "TITLE | AUTHOR |"]) assert.ok(full.includes(words), words);
  assert.ok(!full.includes("Odd"));
  const none = discoveryRequest({ chosen: {} });
  assert.ok(none.includes("No spoilers") && !/Loved|Left|I said so|of 5/.test(none));
  assert.ok(!discoveryRequest({ chosen: { liked: all.liked } }).includes("of 5"));
});

test("an assistant's list is read as untrusted text, and only offered", () => {
  const have = story_("The Known One"), text = "Sure! Here you go:\n\n1. **1984** | George Orwell | genre: Science fiction; mood: Dark; own: x; plot: y | Grim | and good\n| 2. *Table* | X | trope: Dungeon | y |\n|---|---|---|---|\nTITLE | AUTHOR | genre: Fantasy | why\n- the known one | Z | | seen\n86 | Asato\n1984 | again\n<img src=x> | <b>me</b> | genre: <script>";
  const ideas = readIdeas(text, [have, { ...have, id: DEMO, title: "Table" }]);
  assert.deepEqual(ideas.map((i) => [i.title, i.author, i.have?.title ?? null]), [["1984", "George Orwell", null], ["Table", "X", null], ["the known one", "Z", "The Known One"], ["86", "Asato", null], ["<img src=x>", "<b>me</b>", null]]);
  assert.deepEqual([ideas[0].tags, ideas[0].why], [[{ kind: "genre", name: "Science fiction" }, { kind: "mood", name: "Dark" }], "Grim | and good"]);
  assert.deepEqual(readIdeas("X | Y | mood: dark, GRIM", [story_("Z", ["theme:Dark"])])[0].tags, [{ kind: "theme", name: "Dark" }, { kind: "mood", name: "GRIM" }]);  // The reader's own word for it.
  assert.deepEqual([readIdeas("nothing here", []), readIdeas(Array.from({ length: 90 }, (_, i) => `Story ${i} | A`).join("\n"), []).length], [[], 40]);
});

const file = (records, change = () => {}) => { const f = JSON.parse(JSON.stringify(exportDocument(records, day(20)))); change(f); return readFile(JSON.stringify(f)).records; };
const rich = withReason(withDetails(story_("Kept"), { tags: [{ kind: "genre", name: "Fantasy" }, { kind: "own", name: "Shelf" }] }), "start", ["premise"], "a note", day(2)), full = { ...empty, titles: [rich, { ...story_("Plain"), unsure: true }], tastes: [say("Cosy", "like", "mood")] };

test("export and import keep tags, reasons and tastes, and a second import changes nothing", () => {
  assert.deepEqual(file(full), full);
  assert.deepEqual(merge(empty, file(full)).puts, full);
  assert.deepEqual(merge(full, file(full)).puts, empty);
  const { updatedAt, ...rest } = rich;  // The same record, written in another order.
  assert.equal(merge({ ...full, titles: [{ updatedAt, ...rest }, full.titles[1]] }, file(full)).counts.titles.kept, 2);
});

test("a file from before tags existed takes none away", () => {
  const older = (f) => { f.version = 4; delete f.tastes; for (const t of f.titles) { delete t.tags; delete t.reasons; } f.titles[0].author = "Newer"; f.titles[0].updatedAt = day(25).toISOString(); };
  const plan = merge(full, file(full, older));
  assert.deepEqual([plan.puts.titles.length, plan.puts.titles[0].author, plan.puts.titles[0].tags, plan.puts.titles[0].reasons], [1, "Newer", rich.tags, rich.reasons]);
  // In a current file, tags that are gone were taken away on purpose.
  assert.equal("tags" in merge(full, file(full, (f) => { delete f.titles[0].tags; f.titles[0].updatedAt = day(25).toISOString(); })).puts.titles[0], false);
  assert.deepEqual(merge(empty, file(full, older)).puts.titles[1], full.titles[1]);
  assert.deepEqual(merge({ ...empty, deleted: [{ id: "tastes:cosy", deletedAt: day(5).toISOString() }] }, file(full)).puts.tastes, []);
});

test("damaged tags, reasons and tastes are refused with the whole file", () => {
  for (const spoil of [(f) => { f.titles[0].tags = "x"; }, (f) => { f.titles[0].tags[0].kind = "constructor"; }, (f) => { f.titles[0].tags[0].name = "x".repeat(99); }, (f) => { f.titles[0].tags[0].name = 5; }, (f) => { f.titles[0].reasons[0].picks = ["toString"]; },
    (f) => { f.titles[0].reasons[0].event = "__proto__"; }, (f) => { f.titles[0].reasons[0].at = "soon"; }, (f) => { f.tastes[0].stance = "love"; }, (f) => { f.tastes[0].id = "other"; }, (f) => { delete f.tastes; }]) assert.throws(() => file(full, spoil), /damaged/);
});

test("a deleted preference with a long normalized key survives export and import", () => {
  const preference = say("\uFDFA".repeat(60), "like");
  assert.ok(preference.id.length > 600);
  assert.deepEqual(file({ ...empty, tastes: [preference] }).tastes, [preference]);
  const deleted = [{ id: `tastes:${preference.id}`, deletedAt: day(2).toISOString() }];
  assert.deepEqual(file({ ...empty, deleted }).deleted, deleted);
  assert.deepEqual(merge({ ...empty, deleted }, file({ ...empty, tastes: [preference] })).puts.tastes, []);
});

test("invalid preference and reason choices cannot pass by string coercion", () => {
  assert.throws(() => file(full, (f) => { f.tastes[0].kind = "own"; }), /damaged/);
  assert.throws(() => file(full, (f) => { f.tastes[0].stance = ["like"]; }), /damaged/);
  assert.throws(() => file(full, (f) => { f.titles[0].reasons[0].picks = [["premise"]]; }), /damaged/);
  assert.throws(() => addTag([], "genre", "\u0301"));
});

test("a desktop story imported again keeps the tags given here", () => {
  const world = (n) => ({ format: "codex-world", version: 1, fiction: { title: "Old", author: "", cover_url: "", source_url: "", status: "reading", current_chapter: n }, tables: { chapters: [{ number: 1 }, { number: 9 }] } });
  const first = planWorld(empty, world(3), day(1)).puts, tagged = withDetails(first.titles[0], { tags: rich.tags });
  assert.deepEqual(planWorld({ ...empty, ...first, titles: [tagged] }, world(5), day(3), { progress: "file" }).puts.titles[0].tags, rich.tags);
});

test("the demo leaves no trace in tastes or files", () => {
  const all = { ...empty, ...demoRecords(story, day(1)) };
  assert.deepEqual([profile(all.titles, all.journal, []).all, exportDocument(all, day(2)).titles], [[], []]);
});
