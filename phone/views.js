// The screens. Each returns { title, content, actions, back }.

import { FORMATS, KINDS, OUTCOMES, SORTS, STATUS, UNITS, ago, amount, arrange, at, calendar, caughtUp, dayOf, lastRead, matches, milestones, place, plural, remaining, share, step, totals } from "./model.js";
import { changeStatus, journal, moveTo, rated, sessions, state, titles } from "./store.js";
import { entrySheet, moved, progressSheet, titleSheet } from "./sheets.js";
import { attempt, chips, h, icon, options, toast } from "./ui.js";
import { importFile, reminders } from "./settings.js";
import { codexLink, leaveCodex, recordFrom } from "./codexviews.js";
import { reviewLink, talkLink } from "./talksheets.js";
import { unfinished } from "./codex.js";
import { DEMO } from "./demo.js";
import { addDemo, demoNotice } from "./guide.js";
import { discussChapter, recapSheet } from "./recap.js";
import { OPEN, leftOut, narrowed, passes, unknown } from "./discover.js";
import { filterLine, filterSheet, rate, reasonSheet, tagsSheet } from "./discoversheets.js";
import { EVENTS, reason, tagKey, wordsFor } from "./taste.js";

const hue = (id) => { let n = 2166136261; for (const c of id) n = Math.imul(n ^ c.charCodeAt(0), 16777619) >>> 0; return n % 360; };
const page = (title) => `#/title/${encodeURIComponent(title.id)}`;
const button = (name, label, onclick) => h("button", { class: "round", "aria-label": label, onclick }, icon(name));
const open = (id) => { location.hash = `#/title/${encodeURIComponent(id)}`; };
export const addTitle = () => titleSheet(null, open);

function cover(title) {
  return h("span", { class: "cover", style: `--hue:${hue(title.id)}`, "aria-hidden": "true" }, title.cover ? h("img", { src: title.cover, alt: "" }) : h("span", {}, title.title));
}
const bar = (title) => share(title) !== null && h("span", { class: "bar", role: "img", "aria-label": `${Math.floor(share(title) * 100)}%` }, h("i", { style: `width:${share(title) * 100}%` }));

// One tap logs the next chapter. Pages are read many at a time, so they open the panel.
const finishNext = (title) => attempt(async () => moved(title.id, await moveTo(title.id, (t) => ({ [t.unit]: step(t) }))));
const quick = (title) => (title.unit === "page" ? h("button", { class: "tick", "aria-label": `Update page of ${title.title}`, onclick: () => progressSheet(title) }, "Page")
  : h("button", { class: "tick", "data-focus": `finish-${title.id}`, "aria-label": `Finished ${title.unit} ${step(title)} of ${title.title}`, onclick: () => finishNext(title) }, "+1"));

// Reading now

// The order holds while the reader stays here. If a tap moved the row, the next tap would hit another story.
let order = [];
function inProgress(fresh) {
  const found = arrange(titles(), sessions(), { status: "reading" });
  if (!fresh) found.sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id));
  found.sort((a, b) => (a.id === DEMO) - (b.id === DEMO));  // The reader's own stories come first.
  order = found.map((t) => t.id);
  return found;
}

const FEW = 6;
let every = false, waits = [];
// What was left half done: an answer to bring back, or suggestions to decide on. Drawn again only if it changed.
function waitingList() {
  const box = h("div", {}), draw = () => box.replaceChildren(...(waits.length ? [h("section", {}, h("h2", {}, "Waiting for you"), h("ul", { class: "rows" }, waits.slice(0, 2).map((w) => {
    const name = state.titles.get(w.titleId)?.title ?? "", href = w.batch ? reviewLink(w.titleId, w.batch) : talkLink(w.titleId, w.discussion);
    return h("li", {}, h("a", { href }, h("span", {}, h("strong", { class: "plain" }, w.left ? `${w.left} ${w.left === 1 ? "suggestion" : "suggestions"} to decide` : w.batch ? "Suggestions: paste the answer" : `Paste the answer: ${w.question}`), h("small", {}, name))));
  })))] : []));
  draw();
  unfinished().then((found) => { if (JSON.stringify(found) !== JSON.stringify(waits)) { waits = found; draw(); } }).catch(() => {});
  return box;
}

const readLink = (title) => title.link && h("a", { class: "button", href: title.link, target: "_blank", rel: "noopener noreferrer", "aria-label": `Read ${title.title} where you left off` }, "Read ↗");
function lastNote(title) {
  const e = journal(title.id).find((x) => x.body);
  return e && h("button", { class: "note", "aria-label": "Your last note", onclick: () => entrySheet({ entry: e }) }, h("span", { class: "clip" }, e.body), h("small", {}, [KINDS[e.kind], e.position && place({ [e.unit]: e.position[e.unit] }, e.unit)].filter(Boolean).join(" · ")));
}

export function nowView(fresh) {
  if (fresh) every = false;
  const [lead, ...rest] = inProgress(fresh), last = lastRead([...sessions(), ...sessions(DEMO)]), now = new Date();
  const content = [reminders()];
  if (!titles().length) {
    content.push(h("div", { class: "welcome" }, h("h2", {}, "Keep your place in every story"),
      h("p", {}, "Add what you are reading, wherever you read it. One tap records each chapter, and your thoughts stay with the moment you had them."),
      h("button", { class: "primary wide", onclick: addTitle }, "Add your first title"), h("button", { class: "wide", onclick: importFile }, "Import a file"),
      h("div", { class: "pair" }, h("button", { class: "text", onclick: addDemo }, "Try a demo story"), h("a", { class: "button text", href: "#/guide" }, "How it works"))));
  } else if (!lead) {
    content.push(h("div", { class: "welcome" }, h("h2", {}, "Nothing in progress"), h("p", {}, "Pick something from your library, or add a title."),
      h("a", { class: "button primary wide", href: "#/discover" }, "What to read next"), h("a", { class: "button wide", href: "#/library" }, "Open library")));
  } else {
    content.push(h("article", { class: "lead", style: `--hue:${hue(lead.id)}` },
      h("a", { class: "lead-top", href: page(lead) }, cover(lead), h("span", {}, h("strong", {}, lead.title), lead.author && h("small", {}, lead.author),
        h("small", {}, [lead.id === DEMO && "Demo", last.has(lead.id) ? `Read ${ago(last.get(lead.id), now)}` : "Nothing recorded yet"].filter(Boolean).join(" · ")))),
      h("button", { class: "position", "aria-label": `Change position: ${place(lead.position, lead.unit)}`, onclick: () => progressSheet(lead) },
        h("b", {}, at(lead).toLocaleString()), h("span", {}, `${lead.unit === "chapter" && lead.position.volume ? `chapter, volume ${lead.position.volume}` : lead.unit}`, remaining(lead) && h("small", {}, remaining(lead)))),
      bar(lead),
      h("div", { class: "pair" }, lead.unit === "page" ? h("button", { class: "primary", onclick: () => progressSheet(lead) }, "Update page")
        : h("button", { class: "primary", "data-focus": `finish-${lead.id}`, onclick: () => finishNext(lead) }, `Finished ${lead.unit} ${step(lead)}`), readLink(lead)),
      h("div", { class: "pair three" }, h("button", { onclick: () => entrySheet({ titleId: lead.id }) }, "Write"), h("button", { onclick: () => discussChapter(lead.id) }, "Discuss"), h("button", { onclick: () => recapSheet(lead.id), "aria-label": "Recap: where was I?" }, "Recap")),
      lastNote(lead)), waitingList());
    const list = h("ul", { class: "rows" }), draw = () => list.replaceChildren(...rest.slice(0, every ? undefined : FEW).map((t) => row(t, quick(t), last.has(t.id) ? ago(last.get(t.id), now) : null)),
      ...(!every && rest.length > FEW ? [h("li", {}, h("button", { class: "wide text", onclick: () => { every = true; draw(); } }, `Show all ${rest.length + 1} in progress`))] : []));
    draw();
    content.push(rest.length > 0 && h("section", {}, h("h2", {}, "Also reading"), list));
  }
  return { title: "Reading", content, actions: [button("settings", "Settings", () => { location.hash = "#/settings"; }), button("add", "Add a title", addTitle)] };
}

function row(title, end, read) {
  return h("li", {}, h("a", { href: page(title) }, cover(title), h("span", {}, h("strong", {}, title.title),
    h("small", {}, [title.id === DEMO && "Demo", at(title) ? place(title.position, title.unit) : "Not started", at(title) && title.status !== "completed" && remaining(title), read].filter(Boolean).join(" · ")), bar(title))), end);
}

// Library

const shelf = { query: "", status: "all", sort: "recent", filter: { ...OPEN, tags: [] } };
const onlyTag = (tag) => { Object.assign(shelf, { query: "", status: "all", filter: { ...OPEN, tags: [tagKey(tag.name)] } }); location.hash = "#/library"; };
export function libraryView() {
  const all = titles(), list = h("ul", { class: "rows" }), count = h("p", { class: "hint", role: "status" }), narrow = h("div", {}), stars = rated();
  const draw = () => {
    const fit = arrange(all, sessions(), { ...shelf, rated: stars }), found = narrowed(shelf.filter) ? fit.filter((t) => t.id !== DEMO && passes(t, shelf.filter, stars)) : fit, blank = unknown(fit.filter((t) => t.id !== DEMO), shelf.filter, stars);
    narrow.replaceChildren(...[filterLine(shelf.filter, draw), blank > 0 && h("p", { class: "hint" }, leftOut(blank))].filter(Boolean));
    narrow.hidden = !narrow.firstChild;
    count.hidden = found.length === all.length;
    count.textContent = found.length === all.length ? "" : `${found.length} of ${all.length}`;
    list.replaceChildren(...found.map((t) => row(t, shelf.sort === "rating" ? h("span", { class: "tag" }, stars.has(t.id) ? `${stars.get(t.id)} of 5` : "Not rated") : shelf.status === "all" && h("span", { class: "tag" }, STATUS[t.status]))));
    if (!found.length) list.append(h("li", { class: "none" }, all.length ? "No titles match." : "Your library is empty."));
  };
  const counts = Object.fromEntries(Object.entries(STATUS).map(([k, l]) => [k, `${l} ${all.filter((t) => t.status === k && t.id !== DEMO).length}`]));
  draw();
  return { title: "Library", actions: [button("add", "Add a title", addTitle)], content: [
    h("div", { class: "find" }, h("input", { type: "search", enterkeyhint: "search", placeholder: "Title, author or tag", "aria-label": "Search titles", value: shelf.query, oninput: (e) => { shelf.query = e.target.value; draw(); } }),
      h("select", { "aria-label": "Sort", onchange: (e) => { shelf.sort = e.target.value; draw(); } }, options(SORTS, shelf.sort))),
    chips("Status", { all: `All ${all.filter((t) => t.id !== DEMO).length}`, ...counts }, shelf.status, (s) => { shelf.status = s; draw(); }),
    all.some((t) => t.id !== DEMO) && h("div", { class: "pair" }, h("a", { class: "button", href: "#/discover" }, "What to read next"), h("button", { onclick: () => filterSheet(shelf.filter, draw, all) }, "Filter")), narrow, count, list] };
}

// One title

export function titleView(id) {
  leaveCodex();
  const title = state.titles.get(id);
  if (!title) return { title: "Not found", back: "#/library", content: h("p", { class: "none" }, "This title is no longer in your library.") };
  const past = sessions(id).filter((s) => !s.setup).sort((a, b) => b.endedAt.localeCompare(a.endedAt)), entries = journal(id), now = new Date();
  const log = h("ul", { class: "log" });
  const showLog = (all) => log.replaceChildren(...past.slice(0, all ? past.length : 5).map((s) => sessionLine(s, now)),
    ...(!all && past.length > 5 ? [h("li", {}, h("button", { onclick: () => showLog(true) }, `Show all ${past.length}`))] : []));
  showLog(false);
  const rating = entries.find((e) => e.kind === "review" && e.rating)?.rating;
  const events = ["start", ...(title.status in EVENTS ? [title.status] : [])], whys = events.map((event) => [event, reason(title, event)]), passed = (title.reasons ?? []).filter((r) => r.past);
  const saying = (r) => [wordsFor(r).join(", "), r.note].filter(Boolean).join(". ");
  const described = h("section", {}, h("header", {}, h("h2", {}, "What it is like"), h("button", { class: "text", onclick: () => tagsSheet(title) }, title.tags ? "Edit tags" : "Add tags")),
    title.tags && h("div", { class: "tags" }, title.tags.map((t) => h("button", { "aria-label": `Stories with the tag ${t.name}`, onclick: () => onlyTag(t) }, t.name))),
    h("ul", { class: "rows" }, h("li", {}, h("button", { class: "record", onclick: () => rate(title) }, h("strong", { class: "plain" }, "Your rating"), h("small", {}, rating ? `${rating} of 5` : "Not rated yet"))),
      whys.map(([event, r]) => h("li", {}, h("button", { class: "record", onclick: () => reasonSheet(title, event) }, h("strong", { class: "plain" }, event === "start" && title.status === "planned" ? "Why it interests you" : EVENTS[event]), h("small", {}, r ? saying(r) : "Not noted"))))),
    passed.length > 0 && h("details", {}, h("summary", {}, "Earlier reasons"), h("ul", { class: "log" }, passed.map((r) => h("li", {}, h("span", {}, saying(r), h("small", {}, `${EVENTS[r.event]}, ${ago(r.at, now)}`)))))));
  return { title: "", back: "#/library", actions: [id !== DEMO && h("button", { class: "text", onclick: () => titleSheet(title) }, "Edit")].filter(Boolean), content: [
    id === DEMO && demoNotice(),
    h("div", { class: "hero", style: `--hue:${hue(title.id)}` }, cover(title), h("div", {}, h("h1", {}, title.title), title.author && h("p", {}, title.author),
      h("p", { class: "hint" }, title.unsure ? "Format and release status not checked" : FORMATS[title.format].name, title.ongoing && !title.unsure ? ", ongoing" : "", rating && `, rated ${rating} of 5`))),
    h("article", { class: "lead", style: `--hue:${hue(title.id)}` },
      h("button", { class: "position", "aria-label": `Change position: ${place(title.position, title.unit)}`, onclick: () => progressSheet(title) }, h("b", {}, at(title).toLocaleString()),
        h("span", {}, title.position.volume && title.unit !== "volume" ? `${title.unit}, volume ${title.position.volume}` : title.unit, remaining(title) && h("small", {}, remaining(title)))),
      bar(title),
      h("div", { class: "pair" }, title.unit === "page" ? h("button", { class: "primary", onclick: () => progressSheet(title) }, "Update page")
        : h("button", { class: "primary", "data-focus": `finish-${title.id}`, onclick: () => finishNext(title) }, `Finished ${title.unit} ${step(title)}`),
      readLink(title))),
    h("label", { class: "status-row" }, h("span", {}, "Status"), h("select", { onchange: (e) => attempt(async () => { const undo = await changeStatus(title, e.target.value); toast(STATUS[e.target.value], "Undo", undo); }) }, options(STATUS, title.status))),
    h("div", { class: "pair three" }, h("a", { class: "button", href: codexLink(id) }, "Codex"), h("a", { class: "button", href: talkLink(id) }, "Discuss"), h("button", { onclick: () => recordFrom(id) }, "Record")),
    h("button", { class: "wide text", onclick: () => recapSheet(id) }, "Where was I?"),
    id !== DEMO && described,
    h("section", {}, h("header", {}, h("h2", {}, "Journal"), h("button", { class: "text", onclick: () => entrySheet({ titleId: id }) }, "Write")),
      entries.length ? h("ul", { class: "entries" }, entries.map((e) => entryCard(e, false))) : h("p", { class: "none" }, "Nothing written yet.")),
    h("section", {}, h("h2", {}, "History"), past.length ? log : h("p", { class: "none" }, "Reading you record will be listed here."))] };
}

function sessionLine(s, now, named) {
  const title = named && state.titles.get(s.titleId), start = s.from[s.unit] ?? 0, end = s.to[s.unit] ?? 0;
  const span = s.unit !== "page" && Number.isInteger(start) && end - start === 1 ? `${UNITS[s.unit][2]} ${end.toLocaleString()}`
    : s.unit === "page" ? `to p. ${end.toLocaleString()}` : `${UNITS[s.unit][2]} ${(Math.floor(start) + 1).toLocaleString()} to ${end.toLocaleString()}`;
  return h("li", {}, h("span", {}, title ? h("a", { href: page(title) }, title.title) : ago(s.endedAt, now), h("small", {}, span)), h("span", { class: "hint" }, plural(amount(s), s.unit)));
}

// Journal

function entryCard(e, named) {
  const title = named && state.titles.get(e.titleId), now = new Date();
  const facts = [KINDS[e.kind], e.rating && `${e.rating} of 5`, e.outcome && e.outcome !== "open" && OUTCOMES[e.outcome], e.position && place({ [e.unit]: e.position[e.unit] }, e.unit), ago(e.createdAt, now)];
  return h("li", { class: `entry ${e.kind}` }, h("button", { "aria-label": `Edit ${KINDS[e.kind].toLowerCase()}`, onclick: () => entrySheet({ entry: e }) },
    title && h("strong", {}, title.title), e.body && h("span", { class: "words" }, e.body), h("small", {}, facts.filter(Boolean).join(" · "))));
}

const shown = { query: "", kind: "all", most: 50 };
export function journalView() {
  const all = journal(), list = h("ul", { class: "entries" });
  const draw = () => {
    const found = all.filter((e) => (shown.kind === "all" || e.kind === shown.kind) && matches(shown.query, e.body, state.titles.get(e.titleId)?.title ?? ""));
    list.replaceChildren(...found.slice(0, shown.most).map((e) => entryCard(e, true)));
    if (found.length > shown.most) list.append(h("li", {}, h("button", { class: "wide", onclick: () => { shown.most += 100; draw(); } }, "Show more")));
    if (!found.length) list.append(h("li", { class: "none" }, all.length ? "No entries match." : "Thoughts, theories, moments and reviews gather here, each with the place in the story where you wrote it."));
  };
  draw();
  const lead = arrange(titles().filter((t) => t.id !== DEMO), sessions(), { status: "reading" })[0];
  return { title: "Journal", actions: [button("add", "Write an entry", () => entrySheet({ titleId: lead?.id ?? null }))], content: [
    all.length > 0 && h("div", { class: "find" }, h("input", { type: "search", enterkeyhint: "search", placeholder: "Search your entries", "aria-label": "Search entries", value: shown.query, oninput: (e) => { shown.query = e.target.value; draw(); } })),
    all.length > 0 && chips("Kind", { all: "All", ...KINDS }, shown.kind, (k) => { shown.kind = k; draw(); }), list] };
}

// History

const sums = (list) => Object.entries(totals(list)).map(([u, n]) => h("div", {}, plural(n, u))).concat(list.length ? [] : ["Nothing yet"]);
export function historyView() {
  const now = new Date(), all = sessions().filter((s) => !s.setup), pad = (now.getDay() + 6) % 7;
  const days = calendar(all, 28 + pad + 1, now), week = days.slice(-7).flatMap((d) => d.sessions), month = calendar(all, 30, now).flatMap((d) => d.sessions);
  const busiest = Math.max(1, ...days.map((d) => d.sessions.length));
  const byDay = Map.groupBy ? Map.groupBy([...all].sort((a, b) => b.endedAt.localeCompare(a.endedAt)), (s) => dayOf(s.endedAt))
    : [...all].sort((a, b) => b.endedAt.localeCompare(a.endedAt)).reduce((m, s) => m.set(dayOf(s.endedAt), [...(m.get(dayOf(s.endedAt)) ?? []), s]), new Map());
  const marks = milestones(titles().filter((t) => t.id !== DEMO), all).slice(0, 6);
  if (!all.length) return { title: "History", content: h("p", { class: "none" }, "Record a chapter and your reading days appear here.") };
  return { title: "History", content: [
    h("dl", { class: "sums" }, h("div", {}, h("dt", {}, "Last 7 days"), h("dd", {}, sums(week))), h("div", {}, h("dt", {}, "Last 30 days"), h("dd", {}, sums(month)))),
    h("div", { class: "calendar", role: "img", "aria-label": `You read on ${days.filter((d) => d.sessions.length).length} of the last ${days.length} days` },
      ["M", "T", "W", "T", "F", "S", "S"].map((d) => h("span", { class: "head" }, d)),
      days.map((d) => h("span", { style: d.sessions.length ? `--much:${0.35 + 0.65 * (d.sessions.length / busiest)}` : null, class: `${d.sessions.length ? "read" : ""} ${d === days.at(-1) ? "today" : ""}` }, String(Number(d.day.slice(-2)))))),
    marks.length > 0 && h("section", {}, h("h2", {}, "Milestones"), h("ul", { class: "log" }, marks.map((m) => h("li", {}, h("span", {}, h("a", { href: `#/title/${encodeURIComponent(m.titleId)}` }, m.text)), h("span", { class: "hint" }, ago(m.at, now)))))),
    h("section", {}, h("h2", {}, "Days"), [...byDay].slice(0, 30).map(([, list]) => [h("h3", {}, ago(list[0].endedAt, now)), h("ul", { class: "log" }, list.map((s) => sessionLine(s, now, true)))]))] };
}
