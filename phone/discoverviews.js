// What to read next, and what the reader seems to enjoy. Both say where every conclusion comes from.

import { OPEN, leftOut, missing, rankPlanned, revisit, unknown } from "./discover.js";
import { filterLine, filterSheet, ideaSheet, ideasSheet, known, reasonSheet, requestSheet, sayTaste, tagsSheet, tasteSheet } from "./discoversheets.js";
import { DEMO } from "./demo.js";
import { UNITS, place } from "./model.js";
import { changeStatus, titles } from "./store.js";
import { COMMON, TAGS, because, hints, list, reason, shared, wordsFor } from "./taste.js";
import { attempt, h, toast } from "./ui.js";

const page = (id) => `#/title/${encodeURIComponent(id)}`;
const filter = { ...OPEN, tags: [] };
const START = 5;
const most = { planned: START, paused: START };

const VERDICT = { for: "Fits what you like", both: "Something for, something against", little: "Too little to say", against: "Probably not for you" };
const start = (t) => h("button", { class: "primary", onclick: () => attempt(async () => { const undo = await changeStatus(t, "reading"); toast(`${t.title} is on your Reading screen.`, "Undo", undo); }) }, t.status === "paused" ? "Resume" : "Start");
const facts = (t) => [t.author, t.length !== null ? `${t.length.toLocaleString()} ${UNITS[t.unit][t.length === 1 ? 0 : 1]}` : null, t.unsure ? "release status not checked" : t.ongoing ? "still coming out" : "complete"].filter(Boolean).join(" · ");
const line = (mark, words) => h("li", { class: mark }, h("span", { class: "sr-text" }, mark === "pro" ? "For: " : "Against: "), words);
const said = (p) => h("span", {}, h("strong", {}, p.name), p.said ? ", you said so" : [". ", p.why]);

function plannedCard(r) {
  const { title: t, pros, cons, like, tagged } = r, why = reason(t, "start"), unsure = why?.picks.includes("assistant");
  return h("li", { class: "card" }, h("div", {}, h("a", { class: "name", href: page(t.id) }, t.title), h("small", { class: "line" }, facts(t))), h("p", { class: `verdict ${r.verdict}` }, VERDICT[r.verdict]),
    pros.length + cons.length > 0 && h("ul", { class: "grounds" }, pros.map((p) => line("pro", said(p))), cons.map((p) => line("con", said(p)))),
    like.length > 0 && h("p", { class: "hint" }, like.slice(0, 2).map((l) => `Shares ${list(l.tags.slice(0, 3))} with ${l.title}, which you rated ${l.rating}.`).join(" ")),
    why && wordsFor(why).length > 0 && h("p", { class: "hint" }, `Why you noted it: ${list(wordsFor(why).map((w) => w.toLowerCase()))}.${unsure ? " Check that it exists." : ""}`),
    h("div", { class: "pair" }, start(t), !tagged && h("button", { onclick: () => tagsSheet(t) }, "Add tags")));
}
function pausedCard(r) {
  const { title: t, pros, cons } = r;
  return h("li", { class: "card" }, h("div", {}, h("a", { class: "name", href: page(t.id) }, t.title), h("small", { class: "line" }, place(t.position, t.unit))),
    pros.length + cons.length ? h("ul", { class: "grounds" }, pros.map((p) => line("pro", p)), cons.map((p) => line("con", p))) : h("p", { class: "hint" }, "Nothing recorded speaks for or against it."),
    h("div", { class: "pair" }, start(t), !reason(t, "paused") && h("button", { onclick: () => reasonSheet(t, "paused") }, "Why paused?")));
}
const more = (key, all, card, redraw) => [h("ul", { class: "entries" }, all.slice(0, most[key]).map(card)), all.length > most[key] && h("button", { class: "wide", onclick: () => { most[key] += 20; redraw(); } }, `Show more of ${all.length}`)];

export function discoverView(moved) {
  if (moved) Object.assign(most, { planned: START, paused: START });
  const box = h("div", { class: "stack wider" }), all = titles().filter((t) => t.id !== DEMO);
  const draw = () => {
    const now = known(), planned = all.filter((t) => t.status === "planned"), paused = all.filter((t) => t.status === "paused"), ranked = rankPlanned(all, now, filter), back = revisit(all, now, filter), lack = missing(all, now);
    const blank = unknown([...planned, ...paused], filter, now.rated), pool = [...planned, ...paused];
    box.replaceChildren(...[
      pool.length > 0 && h("div", { class: "pair" }, h("button", { onclick: () => filterSheet(filter, draw, pool, { rating: false }) }, "Filter"), h("a", { class: "button", href: "#/taste" }, "Your taste")),
      filterLine(filter, draw), blank > 0 && h("p", { class: "hint" }, leftOut(blank)),
      lack && h("div", { class: "notice" }, h("p", {}, lack), h("a", { class: "button wide", href: "#/taste" }, "Your taste")),
      h("section", {}, h("h2", {}, "From your planned list"), ranked.length ? [!lack && h("p", { class: "hint" }, "In order of fit: what you said counts before what your ratings suggest.", ranked.some((r) => [...r.pros, ...r.cons].some((p) => p.common)) && ` ${COMMON}`), more("planned", ranked, plannedCard, draw)]
        : h("p", { class: "none" }, planned.length ? "No planned story matches the filter." : "Your planned list is empty. Add what others recommend, and it is compared with what you like.")),
      paused.length > 0 && h("section", {}, h("h2", {}, "Paused, worth another look?"), back.length ? more("paused", back, pausedCard, draw) : h("p", { class: "none" }, "No paused story matches the filter.")),
      h("section", {}, h("h2", {}, "Find something new"), h("p", { class: "hint" }, "This app knows only your library. An assistant can suggest other stories. It gets the text you copy and nothing else."),
        h("div", { class: "pair" }, h("button", { onclick: () => requestSheet(filter) }, "Ask an assistant"), h("button", { onclick: ideaSheet }, "Add an idea")), h("button", { class: "text wide", onclick: ideasSheet }, "Paste an assistant's list")),
    ].flat(Infinity).filter(Boolean));
  };
  draw();
  return { title: "What to read next", back: "#/library", content: box };
}

export function tasteView() {
  const now = known(), row = (e, words) => h("li", {}, h("button", { class: "record", onclick: () => tasteSheet(e) }, h("strong", {}, e.name), h("small", {}, `${TAGS[e.kind]} · ${words}`)));
  const group = (name, hint, found, words) => found.length > 0 && h("section", {}, h("h2", {}, name), hint && h("p", { class: "hint" }, hint), h("ul", { class: "rows" }, found.map((e) => row(e, words(e)))));
  const of = (source, stance) => now.all.filter((e) => e.source === source && (!stance || e.stance === stance)), hinted = now.all.filter((e) => e.source === "little" && hints(e)), little = now.all.filter((e) => e.source === "little" && !hints(e)), told = (e) => (e.differs ? `You said so. ${because(e)} That points the other way.` : "You said so");
  const alike = shared(now).slice(0, 6), silent = titles().filter((t) => t.id !== DEMO && ["completed", "dropped"].includes(t.status) && !now.rated.has(t.id)).length;
  return { title: "Your taste", back: "#/discover", content: [
    h("p", {}, now.rated.size ? `Drawn from ${now.rated.size} rated ${now.rated.size === 1 ? "story" : "stories"}, ${now.both} of them with tags.` : "Nothing is rated yet, so nothing can be said about your taste."),
    h("p", { class: "hint" }, "Only what you say and how you rate counts. How much you read, and whether you finished or dropped a story, can have many reasons."),
    h("button", { class: "wide", onclick: sayTaste }, "Say what you like"),
    group("You like", null, of("said", "like"), told), group("You would rather not", null, of("said", "avoid"), told),
    group("You seem to like", `Judging by at least two ratings. Tap one to correct it.${now.all.some((e) => e.source === "ratings" && e.common) ? ` ${COMMON}` : ""}`, of("ratings", "like"), because), group("You seem not to like", "Judging by at least two ratings. Tap one to correct it.", of("ratings", "avoid"), because),
    group("Mixed", "Your ratings disagree, so nothing is concluded.", of("mixed"), because),
    alike.length > 0 && h("section", {}, h("h2", {}, "What stories you enjoyed share"), h("ul", { class: "log" }, alike.map((e) => h("li", {}, h("span", {}, h("strong", {}, e.name), h("small", {}, `${list(e.liked.slice(0, 4).map((s) => s.title))}${e.liked.length > 4 ? ` and ${e.liked.length - 4} more` : ""}${e.disliked.length ? `. Also ${list(e.disliked.slice(0, 2).map((s) => s.title))}, which you did not enjoy` : ""}`)))))),
    group("Only hints", "Too weak to count: these stories are not rated.", hinted, hints), group("You asked for no conclusion", null, of("said", "ignore"), () => "Left out"),
    little.length > 0 && h("details", {}, h("summary", {}, `Too little to say (${little.length})`), h("ul", { class: "rows" }, little.map((e) => row(e, e.rated ? "One rated story" : "No rated story")))),
    silent > 0 && h("p", { class: "hint" }, `${silent} finished or dropped ${silent === 1 ? "story has" : "stories have"} no rating. Rating them, from their own page, tells the most.`)] };
}
