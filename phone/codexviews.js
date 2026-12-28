// A story's encyclopedia, as the reader knew it at the chosen point.

import { codex, forDesktop, forget, prepare } from "./codex.js";
import { duplicatesSheet, editSheet, knowledgeSheet, mergeSheet, recordSheet } from "./codexsheets.js";
import { BASES, ENTRY_KINDS, findEntry, gist, refresher, search, sentence } from "./knowledge.js";
import { UNITS, place } from "./model.js";
import { state } from "./store.js";
import { fileSheet } from "./settings.js";
import { topicFor } from "./talk.js";
import { askSheet, suggestSheet, talkLink } from "./talksheets.js";
import { attempt, chips, h, icon, sheet, toast } from "./ui.js";

// Looking back lasts while the reader stays in one codex. Opening it always starts from now.
const looking = { id: null, at: null, kind: "overview", query: "" };
export function leaveCodex() { Object.assign(looking, { id: null, at: null, kind: "overview", query: "" }); }

export const codexLink = (id, entry) => `#/codex/${encodeURIComponent(id)}${entry === undefined ? "" : `/${encodeURIComponent(entry)}`}`;
export const recordFrom = (id) => attempt(async () => { await prepare(id); const known = codex(id); if (known.broken) throw new Error("The story records cannot be read."); recordSheet(id, known); });

// What every screen about a story needs first: { title, known, go }, or { early } with something to show instead.
export function enter(id, redraw) {
  const title = state.titles.get(id);
  if (!title) return { early: { title: "Not found", back: "#/library", content: h("p", { class: "none" }, "This title is no longer in your library.") } };
  if (looking.id !== id) { leaveCodex(); looking.id = id; }
  const known = codex(id, looking.at);
  if (!known) {
    const here = location.hash;
    prepare(id).then(() => { if (location.hash === here && codex(id)) redraw(); }).catch((problem) => attempt(() => { throw problem; }));
    return { early: { waiting: true } };
  }
  if (known.broken) return { early: { title: "Codex", back: `#/title/${encodeURIComponent(id)}`, content: h("p", { class: "none" }, "The story records for this title are damaged and cannot be shown. Your progress and journal are not affected. Import the story again from the desktop app.") } };
  return { title, known, go: (at) => { looking.at = at === null || at >= known.progress ? null : at; redraw(); } };
}

export function codexView(id, entryId, redraw, moved) {
  const { early, title, known, go } = enter(id, redraw), back = entryId === undefined ? `#/title/${encodeURIComponent(id)}` : codexLink(id);
  if (early) return early;
  if (moved && entryId === undefined) looking.query = "";
  const add = h("button", { class: "round", "aria-label": "Record something", onclick: () => recordSheet(id, known, entryId && findEntry(known.view, entryId)) }, icon("add"));
  return { title: entryId === undefined ? title.title : "", back, actions: [add], content: [pointBar(known, go), ...(entryId === undefined ? home(id, known, redraw) : entryPage(id, known, entryId))] };
}

export const at = (known, n) => (n === 0 ? "Before the start" : place({ [known.unit]: n }, known.unit));

export function pointBar(known, go) {
  const { progress, unit } = known, name = known.view.chapters.find((c) => c.number === known.at)?.title;
  const step = (symbol, label, to, off) => h("button", { class: "round", "aria-label": label, "data-focus": label, disabled: off, onclick: () => go(to) }, symbol);
  return h("div", { class: `when${known.now ? "" : " past"}` },
    step("‹", `One ${unit} back`, Math.max(0, Math.ceil(known.at) - 1), known.at <= 0),
    h("button", { class: "point", "aria-label": `Known at ${at(known, known.at)}. Choose another point`, onclick: () => pointSheet(known, go) },
      h("strong", {}, known.now ? `Now, ${at(known, known.at)}` : `As of ${at(known, known.at)}`), name && h("small", {}, name)),
    known.now ? null : h("button", { class: "text", onclick: () => go(null) }, "Now"),
    step("›", `One ${unit} forward`, Math.min(progress, Math.floor(known.at) + 1), known.now));
}

function pointSheet(known, go) {
  const range = h("input", { type: "range", min: 0, max: known.progress, step: 1, value: known.at, "aria-label": `Point in ${UNITS[known.unit][1]}` }), shown = h("output", { class: "big" });
  // The last step is the exact position, which can be a half chapter.
  const chosen = () => Math.min(known.progress, Number(range.value)), draw = () => { shown.textContent = at(known, Number(range.value) >= Math.floor(known.progress) ? known.progress : chosen()); };
  range.addEventListener("input", draw);
  draw();
  sheet("Look back", (close) => h("div", { class: "stack" }, h("p", {}, "See the story as you knew it then. It never shows anything past your own progress."), shown, range,
    h("button", { class: "primary wide", onclick: () => { close(); go(Number(range.value) >= Math.floor(known.progress) ? null : chosen()); } }, "Show")));
}

const doubt = (a) => (a.basis !== "narrative" ? BASES[a.basis] : a.status !== "verified" && "Unverified");
const entryLink = (id, view, entryId) => h("a", { href: codexLink(id, entryId) }, view.entries.find((e) => e.id === entryId).name);

function home(id, known, redraw) {
  const { view } = known;
  if (!view.entries.length) {
    return [h("div", { class: "welcome" }, h("h2", {}, known.now ? "Nothing recorded yet" : "Nothing known yet at this point"),
      h("p", {}, "Write down who people are and what you learn. Each note is tied to where you are, so you can look back without spoilers."),
      h("button", { class: "primary wide", onclick: () => recordSheet(id, known) }, "Record something"),
      known.now && known.at > 0 && h("button", { class: "wide", onclick: () => suggestSheet(id, known) }, "Start from a summary"))];
  }
  const present = Object.keys(ENTRY_KINDS).filter((k) => view.entries.some((e) => e.kind === k));
  if (!["overview", "all", ...present].includes(looking.kind)) looking.kind = "overview";
  const body = h("div", { class: "stack" });
  const row = (e, line) => h("li", {}, h("a", { href: codexLink(id, e.id) }, h("span", {}, h("strong", {}, e.name),
    h("small", { class: "clip" }, line ?? gist(e)?.value ?? (e.aliases.length ? `Also ${e.aliases.join(", ")}` : "")))), h("span", { class: "tag" }, e.kind === "mystery" ? (e.resolved ? "Answered" : "Open") : e.kind !== looking.kind && ENTRY_KINDS[e.kind][0]));
  const draw = () => {
    if (looking.query.trim()) {
      const inKind = (e) => ["overview", "all"].includes(looking.kind) || e.kind === looking.kind;
      const found = search(view, looking.query, Infinity).filter((r) => inKind(r.entry)).slice(0, 50);
      // A match on the name needs no explanation.
      body.replaceChildren(found.length ? h("ul", { class: "rows" }, found.map(({ entry, matches }) => row(entry, matches.filter((m) => m.label !== "name" || m.text !== entry.name).map((m) => (m.label === "name" ? `Also ${m.text}` : m.text))[0])))
        : h("p", { class: "none" }, `Nothing you know ${known.now ? "" : "at this point "}matches.`));
    } else if (looking.kind === "overview") body.replaceChildren(...overview(id, known, row));
    else body.replaceChildren(h("ul", { class: "rows" }, view.entries.filter((e) => looking.kind === "all" || e.kind === looking.kind).map((e) => row(e))), looking.kind === "all" && known.now && view.entries.length > 1 ? h("button", { class: "wide", onclick: () => duplicatesSheet(id, known) }, "Look for duplicates") : "");
  };
  draw();
  return [h("div", { class: "find" }, h("input", { type: "search", enterkeyhint: "search", placeholder: "Names, aliases, facts", "aria-label": "Search the codex", value: looking.query, oninput: (e) => { looking.query = e.target.value; draw(); } })),
    chips("Show", { overview: "Overview", all: "All", ...Object.fromEntries(present.map((k) => [k, ENTRY_KINDS[k][1]])) }, looking.kind, (k) => { looking.kind = k; draw(); }), body];
}

const section = (name, ...content) => h("section", {}, h("h2", {}, name), content);

function overview(id, known, row) {
  const { view } = known, now = refresher(view, known.unit), list = h("div", {});
  const showChapters = (all) => list.replaceChildren(...now.developments.slice(0, all ? undefined : 3).flatMap((d) => [h("h3", {}, at(known, d.chapter)),
    h("ul", { class: "log" }, d.records.map((a) => recordLine(id, known, a, true)), d.more > 0 && h("li", { class: "hint" }, `And ${d.more} more`))]),
  ...(!all && now.developments.length > 3 ? [h("button", { class: "wide", onclick: () => showChapters(true) }, "Show earlier")] : []));
  showChapters(false);
  const check = view.checkpoints.at(-1);
  return [now.developments.length > 0 && section("Recently", list),
    now.mysteries.length > 0 && section("Open mysteries", h("ul", { class: "rows" }, now.mysteries.map((e) => row(e))), now.moreMysteries > 0 && h("p", { class: "hint" }, `And ${now.moreMysteries} more`)),
    now.characters.length > 0 && section("Main characters", h("ul", { class: "rows" }, now.characters.map((e) => row(e)))),
    now.theories.length > 0 && section("Theories", h("ul", { class: "log" }, now.theories.map((a) => recordLine(id, known, a, true)))),
    check && h("p", { class: "hint" }, `What you knew by ${at(known, check.chapter)} was written down in one go, so earlier points show less than you knew.`),
    known.now && known.unit === "chapter" && h("button", { class: "text", onclick: () => toDesktop(id) }, "Send to the desktop app")].filter(Boolean);
}

// One record. Tapping it opens its details. `named` says who it is about, away from that entry's own page.
function recordLine(id, known, a, named) {
  const { view } = known, entry = view.entries.find((e) => e.id === a.subject), label = a.kind === "fact" && !["description", "detail", "theory"].includes(a.predicate) ? a.predicate : "";
  let words;
  if (a.kind === "name") {
    const first = a.known_from === entry.introduced_in, who = named && a.value !== entry.name && h("strong", {}, entry.name);
    words = first && a.value === entry.name ? [h("strong", {}, a.value)] : a.value === entry.name ? ["Now known as ", h("strong", {}, a.value)] : who ? [who, ` is also called ${a.value}`] : [`Also called ${a.value}`];
  } else words = [named && a.object === null && h("strong", {}, `${entry.name}${label ? "," : ":"} `), label && `${label}: `, sentence(view, a)];
  return h("li", { class: a.state === "current" ? "" : "old" }, h("button", { class: "record", onclick: () => knowledgeSheet(id, known, a) },
    h("span", {}, words),
    h("small", {}, [doubt(a), a.state === "changed" && "No longer true", a.state === "corrected" && "Was never true", a.conflicts_with.length > 0 && "Conflicts with another record", at(known, a.known_from)].filter(Boolean).join(" · "))));
}

function entryPage(id, known, entryId) {
  const { view } = known, entry = findEntry(view, entryId);
  if (!entry) return [h("p", { class: "none" }, `Nothing is known about this at ${at(known, known.at)}.`)];
  const lines = (list) => h("ul", { class: "log" }, list.map((a) => recordLine(id, known, a))), of = (test) => entry.history.filter(test), current = (a) => a.state === "current";
  const about = gist(entry), facts = entry.facts.filter((a) => a !== about), theories = of((a) => a.basis === "theory" && current(a)), ties = of((a) => a.kind === "relationship" && current(a) && a.basis !== "theory" && a.object !== a.subject);
  const reveals = of((a) => a.kind === "identity" && current(a) && a.basis !== "theory"), past = of((a) => !current(a)), notes = view.notes.filter((n) => n.entry === entry.id);
  const names = of((a) => a.kind === "name" && a.value !== entry.name && current(a));
  const talk = known.discussions.filter((d) => d.entry_id !== null && findEntry(view, d.entry_id) === entry).reverse().slice(0, 5), twins = view.duplicates.filter((d) => findEntry(view, d.entry_id) === entry && d.merge);
  const met = entry.own && known.now && entry.history.find((a) => a.own && a.kind === "name" && a.predicate === "primary" && a.subject_id === entry.id);
  const others = [...new Set(ties.map((a) => (a.subject === entry.id ? a.object : a.subject)))];
  return [
    h("div", {}, h("h1", {}, entry.name), h("p", { class: "hint" }, `${ENTRY_KINDS[entry.kind][0]}${entry.kind === "mystery" ? (entry.resolved ? ", answered" : ", open") : ""}. First met: ${at(known, entry.introduced_in)}`),
      entry.aliases.length > 0 && h("p", {}, `Also known as ${entry.aliases.join(", ")}`)),
    about && lines([about]), reveals.length > 0 && section("Revealed", lines(reveals)), facts.length > 0 && section("Facts", lines(facts)),
    ties.length > 0 && section("Connections", lines(ties), h("div", { class: "links" }, others.map((o) => entryLink(id, view, o)))),
    theories.length > 0 && section("Theories", lines(theories)),
    notes.length > 0 && section("Your notes", h("ul", { class: "log" }, notes.map((n) => h("li", {}, h("span", { class: "words" }, n.body), h("span", { class: "hint" }, at(known, n.chapter)))))),
    h("div", { class: "pair" }, h("button", { onclick: () => recordSheet(id, known, entry) }, "Record"), h("button", { onclick: () => askSheet(id, known, { topic: topicFor(entry), entry }) }, "Discuss")),
    talk.length > 0 && section("Discussions", h("ul", { class: "rows" }, talk.map((d) => h("li", {}, h("a", { href: talkLink(id, d.id) }, h("span", {}, h("strong", {}, d.question || d.body), h("small", {}, at(known, d.at)))))))),
    (past.length > 0 || names.length > 0) && h("details", {}, h("summary", {}, "Names and earlier records"), lines([...names, ...past.filter((a) => !names.includes(a))])),
    twins.map((d) => h("div", { class: "status-row" }, h("span", {}, `${d.name || "A duplicate"} was merged into this`), h("button", { onclick: () => attempt(async () => toast("Separated.", "Undo", await forget(id, d.merge))) }, "Separate"))),
    known.now && h("div", { class: "pair" }, met && h("button", { onclick: () => editSheet(id, known, met) }, "Name and first meeting"), view.entries.length > 1 && h("button", { onclick: () => mergeSheet(id, known, entry) }, "Merge a duplicate")),
    entry.own && h("button", { class: "danger", onclick: () => knowledgeSheet.remove(id, entry.id, () => { location.hash = codexLink(id); }) }, "Delete this entry")];
}

const toDesktop = (id) => attempt(async () => {
  const name = state.titles.get(id).title.replace(/[^\p{L}\p{N}]+/gu, "-").slice(0, 60);
  fileSheet("Send to the desktop app", await forDesktop(id), `${name}.codex.json`, ["One file with this story and what you recorded here, for the desktop app. It adds the story as a new one and changes nothing there. Your journal goes along as notes. Discussions, reading days, ratings and undecided suggestions stay here.",
    "The file holds everything recorded, also past your progress. It is not encrypted. Half chapters are rounded up, since the desktop counts whole ones."]);
});
