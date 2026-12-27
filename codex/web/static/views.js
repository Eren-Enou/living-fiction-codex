// The tabs of a world. Each takes ctx and returns elements. ctx.world holds only gated knowledge.

import { ago, api, h, toast } from "./dom.js";
import { KINDS, assertionForm, chapterForm, describe, entryForm, noteForm, remove } from "./forms.js";
import { graph } from "./graph.js";

const entryOf = (ctx, id) => ctx.world.entries.find((e) => e.id === id || e.merged_ids.includes(id));
const ch = (n) => h("span", { class: "ch", title: `Chapter ${n}` }, `ch ${n}`);
const empty = (...text) => h("p", { class: "empty" }, ...text);

function entryLink(ctx, id) {
  const entry = entryOf(ctx, id);
  return h("a", { href: ctx.href("codex", entry.id) }, entry.name);
}

function marks(a) {
  return [
    a.basis === "theory" && h("span", { class: "mark guess" }, "theory"),
    a.basis === "interpretation" && h("span", { class: "mark guess" }, "interpretation"),
    a.origin === "ai" && h("span", { class: "mark guess" }, "AI"),
    a.basis === "narrative" && (a.status === "verified"
      ? h("span", { class: "mark ok", title: "Verified against the text" }, "✓", h("span", { class: "sr" }, " verified"))
      : h("span", { class: "mark" }, "unverified")),
    a.state === "current" && a.conflicts_with.length > 0 && h("span", { class: "mark warn" }, "conflicting accounts"),
  ];
}

// A record as a sentence with links.
function sentence(ctx, a, about) {
  if (a.kind === "relationship") {
    return [entryLink(ctx, a.subject), ` ${a.predicate} `, entryLink(ctx, a.object), a.value && h("span", { class: "muted" }, ` (${a.value})`)];
  }
  if (about && a.kind === "name") {
    return a.predicate === "primary" ? ["Name learned: ", entryLink(ctx, a.subject)] : [entryLink(ctx, a.subject), ` is also called ${a.value}`];
  }
  if (about && a.kind === "identity") return [describe(ctx.world, a)];
  const text = a.kind === "fact" ? [h("span", { class: "label" }, a.predicate), " ", a.value] : [describe(ctx.world, a)];
  return about ? [entryLink(ctx, a.subject), " · ", ...text] : text;
}

const gist = (entry) => (entry.facts.find((f) => f.predicate === "description") ?? entry.facts[0])?.value ?? "";

function section(title, ...content) {
  return h("section", {}, h("h2", {}, title), ...content);
}

// Refresher

export function refresherView(ctx) {
  const { world, fiction } = ctx, r = world.refresher;
  if (!world.entries.length && !world.notes.length) return firstSteps(ctx);
  const entries = (ids) => ids.map((id) => entryOf(ctx, id));
  const list = (ids) => h("ul", { class: "gists" }, entries(ids).map((e) =>
    h("li", {}, h("a", { href: ctx.href("codex", e.id) }, e.name), h("p", {}, gist(e)))));
  const people = entries(r.characters);

  return h("div", { class: "refresher" },
    h("header", { class: "page-head" },
      h("h1", {}, world.chapter === fiction.current_chapter ? "Where you left off" : `The story as of chapter ${world.chapter}`),
      h("p", { class: "muted" }, `You last updated your progress ${ago(fiction.last_read_at)}, at chapter ${fiction.current_chapter}.`)),
    h("div", { class: "columns" },
      h("div", {},
        section(r.since > 0 ? `Since chapter ${r.since}` : "So far",
          r.developments.length ? r.developments.map((d) => chapterBlock(ctx, d.chapter, d.records)) : empty("Nothing new was recorded in these chapters.")),
        r.relationships.length > 0 && section("How things stand", h("ul", { class: "plain" },
          r.relationships.map((a) => h("li", {}, sentence(ctx, a)))))),
      h("div", {},
        people.length > 0 && section("People to remember", h("ul", { class: "gists" }, people.map((e) =>
          h("li", {}, h("a", { href: ctx.href("codex", e.id) }, e.name),
            e.aliases.length > 0 && h("span", { class: "muted" }, ` also ${e.aliases.join(", ")}`),
            h("p", {}, gist(e)))))),
        section("Open mysteries", r.mysteries.length ? list(r.mysteries) : empty("No open mysteries recorded.")),
        r.theories.length > 0 && section("Your theories", h("ul", { class: "plain" }, r.theories.map((a) => h("li", {}, sentence(ctx, a, true), " ", ch(a.known_from))))),
        r.mechanics.length > 0 && section("How this world works", list(r.mechanics)),
        r.notes.length > 0 && section("Your notes", noteList(ctx, r.notes)))));
}

function firstSteps(ctx) {
  return h("div", { class: "blank" },
    h("h1", {}, ctx.world.chapter === 0 ? "You have not started this one yet" : "Nothing recorded yet"),
    h("p", {}, "Add the people, places and questions you want to remember. Each is dated by chapter, so you can return to any point without spoilers."),
    h("button", { class: "primary", onclick: () => entryForm(ctx) }, "Add the first entry"));
}

function chapterBlock(ctx, number, records) {
  const title = ctx.world.chapters.find((c) => c.number === number)?.title;
  return h("div", { class: "chapter-block" },
    h("h3", {}, `Chapter ${number}`, title && h("span", { class: "muted" }, ` ${title}`)),
    h("ul", { class: "plain" }, records.map((a) => h("li", { class: a.supersedes.length ? "turn" : "" }, eventOr(ctx, a)))));
}

function eventOr(ctx, a) {
  const entry = entryOf(ctx, a.subject);
  return a.kind === "name" && a.known_from === entry.introduced_in
    ? [h("strong", {}, entryLink(ctx, entry.id))] : [sentence(ctx, a, true), "\u00a0", marks(a)];
}

// Codex

let kindFilter = "all";

export function codexView(ctx) {
  const { world } = ctx;
  if (!world.entries.length) return firstSteps(ctx);
  const entry = ctx.entryId ? entryOf(ctx, ctx.entryId) : null;
  const present = Object.keys(KINDS).filter((k) => world.entries.some((e) => e.kind === k));
  if (kindFilter !== "all" && !present.includes(kindFilter)) kindFilter = "all";
  const shown = present.filter((k) => kindFilter === "all" || k === kindFilter);

  return h("div", { class: `codex ${ctx.entryId ? "has-entry" : ""}` },
    h("aside", {},
      h("div", { class: "row" },
        h("select", { "aria-label": "Show kind", value: kindFilter, onchange: (e) => { kindFilter = e.target.value; ctx.render(); } },
          h("option", { value: "all" }, "Everything"),
          present.map((k) => h("option", { value: k, selected: k === kindFilter }, KINDS[k][1]))),
        h("button", { class: "primary", onclick: () => entryForm(ctx) }, "New entry")),
      shown.map((k) => h("div", { class: "group" }, h("h2", {}, KINDS[k][1]),
        h("ul", {}, world.entries.filter((e) => e.kind === k).map((e) =>
          h("li", {}, h("a", { href: ctx.href("codex", e.id), "aria-current": entry?.id === e.id && "page" }, e.name,
            e.resolved && h("span", { class: "mark ok" }, "solved")))))))),
    h("article", {}, entry ? entryPage(ctx, entry)
      : empty(ctx.entryId ? `You have not met this entry by chapter ${world.chapter}.` : "Choose an entry to read what you know about it.")));
}

function entryPage(ctx, entry) {
  const { world } = ctx;
  const ties = world.relationships.filter((a) => a.subject === entry.id || a.object === entry.id);
  const theories = world.theories.filter((a) => (a.subject === entry.id || a.object === entry.id) && a.state === "current");
  const notes = world.notes.filter((n) => n.entry === entry.id);
  const add = (type) => () => assertionForm(ctx, entry, type);
  const line = (a) => h("li", { class: "record" }, h("div", {}, sentence(ctx, a), "\u00a0", marks(a), a.source_note && h("q", {}, a.source_note.replace(/^[“"]|[”"]$/g, ""))), ch(a.known_from), tools(ctx, entry, a));

  return [
    h("a", { class: "back", href: ctx.href("codex") }, "← All entries"),
    h("header", { class: "page-head" },
      h("p", { class: "muted" }, `${KINDS[entry.kind][0]}, introduced in chapter ${entry.introduced_in}`),
      h("h1", {}, entry.name),
      entry.aliases.length > 0 && h("p", {}, "Also known as ", entry.aliases.join(", ")),
      h("div", { class: "row" },
        h("button", { onclick: add("fact") }, "Add fact"), h("button", { onclick: add("relationship") }, "Add relationship"),
        h("button", { onclick: add("name") }, "Add name"), h("button", { onclick: add("theory") }, "Add theory"),
        h("button", { onclick: () => noteForm(ctx, entry) }, "Add note"),
        h("details", { class: "menu" }, h("summary", {}, "More"), h("div", {},
          h("button", { onclick: add("identity") }, "Reveal identity"),
          h("button", { onclick: () => entryForm(ctx, entry) }, "Edit entry"),
          h("button", { class: "danger", onclick: () => remove(ctx, "entries", entry.id, entry.name) }, "Delete entry"))))),
    section("What you know", entry.facts.length ? h("ul", { class: "records" }, entry.facts.map(line)) : empty("No facts recorded yet.")),
    ties.length > 0 && section("Relationships", h("ul", { class: "records" }, ties.map(line))),
    theories.length > 0 && section("Theories", h("ul", { class: "records" }, theories.map(line))),
    notes.length > 0 && section("Your notes", noteList(ctx, notes)),
    section("How this knowledge changed", h("ol", { class: "history" }, entry.history.map((a) => historyLine(ctx, entry, a)))),
  ];
}

function historyLine(ctx, entry, a) {
  const by = a.superseded_by.map((id) => entry.history.find((x) => x.id === id)).filter(Boolean)[0];
  const fate = a.state === "changed" ? "No longer true" : a.state === "corrected" ? "Turned out to be false" : null;
  return h("li", { class: `record ${a.state}` }, ch(a.known_from),
    h("div", {}, h("span", { class: "what" }, sentence(ctx, a)), " ", marks(a),
      fate && h("p", { class: "fate" }, by ? `${fate} as of chapter ${by.known_from}: ${describe(ctx.world, by)}` : fate)),
    tools(ctx, entry, a));
}

function tools(ctx, entry, a) {
  const type = a.basis === "theory" && a.kind === "fact" ? "theory" : a.kind;
  // Editing happens from the record's own side, so "A mentors B" is never reversed.
  const owner = entryOf(ctx, a.subject);
  const records = new Map(ctx.world.entries.flatMap((e) => e.history).map((x) => [x.id, x]));
  const linked = [...a.supersedes, ...a.conflicts_with].filter((id) => records.has(id));
  const unlink = async (id) => {
    const path = (x, y) => `/fictions/${ctx.fiction.id}/assertions/${x}/links/${y}`;
    try {
      // A conflict is shown on both records but stored on one of them.
      await api("DELETE", path(a.id, id)).catch(() => api("DELETE", path(id, a.id)));
      ctx.reload();
    } catch (problem) { toast(problem.message); }
  };
  return h("details", { class: "menu" }, h("summary", { "aria-label": `Actions for ${describe(ctx.world, a)}` }, "⋯"), h("div", {},
    h("button", { onclick: () => assertionForm(ctx, owner, type, a) }, "Edit"),
    a.kind !== "name" && a.kind !== "identity" && a.state === "current" &&
      h("button", { onclick: () => assertionForm(ctx, owner, a.kind, null, a) }, "Replace from a later chapter"),
    linked.map((id) => h("button", { onclick: () => unlink(id) }, `Unlink from “${describe(ctx.world, records.get(id)).slice(0, 40)}”`)),
    h("button", { class: "danger", onclick: () => remove(ctx, "assertions", a.id, "record") }, "Delete")));
}

function noteList(ctx, notes) {
  return h("ul", { class: "notes" }, notes.map((n) => h("li", {}, h("p", {}, n.body),
    h("div", { class: "row small" }, ch(n.chapter), n.entry && entryLink(ctx, n.entry), h("span", { class: "grow" }),
      h("button", { class: "quiet", onclick: () => noteForm(ctx, null, n) }, "Edit"),
      h("button", { class: "quiet", onclick: () => remove(ctx, "notes", n.id, "note") }, "Delete")))));
}

// Relationships

export function relationshipsView(ctx) {
  const { world } = ctx;
  const panel = h("div", { class: "graph-panel", "aria-live": "polite" });
  const show = (id) => {
    const ties = id ? world.relationships.filter((a) => a.subject === id || a.object === id) : world.relationships;
    panel.replaceChildren(
      h("h2", {}, id ? entryLink(ctx, id) : "All current relationships"),
      h("ul", { class: "plain" }, ties.map((a) => h("li", {}, sentence(ctx, a), " ", ch(a.known_from)))));
  };
  show(null);
  const drawing = graph(world.entries, world.relationships, show);
  return h("div", {},
    h("header", { class: "page-head" }, h("h1", {}, "Relationships"),
      h("p", { class: "muted" }, `As they stand at chapter ${world.chapter}. Select someone to see only their ties; drag to rearrange.`)),
    drawing ? [h("div", { class: "graph-layout" }, drawing, panel),
      h("p", { class: "legend muted" }, h("i", { class: "circle" }), "Character ", h("i", { class: "square" }), "Faction ", h("i", { class: "diamond" }), "Location ", h("i", { class: "dot" }), "Other")]
      : empty("No relationships are known at this chapter. Add one from an entry in the codex."));
}

// Timeline

let everything = false;

export function timelineView(ctx) {
  const { world } = ctx;
  const byChapter = new Map();
  const seen = new Set();
  for (const entry of world.entries) for (const a of entry.history) {
    if (seen.has(a.id) || a.basis === "theory") continue;
    seen.add(a.id);
    const isEvent = entryOf(ctx, a.subject).kind === "event" && a.kind === "name";
    if (!everything && !isEvent && !a.supersedes.length && a.kind !== "identity") continue;
    if (!byChapter.has(a.known_from)) byChapter.set(a.known_from, []);
    byChapter.get(a.known_from).push(a);
  }
  const chapters = [...byChapter.keys()].sort((a, b) => a - b);
  return h("div", { class: "timeline" },
    h("header", { class: "page-head" }, h("h1", {}, "Timeline"),
      h("div", { class: "row" }, h("p", { class: "muted" }, "In the order you learned it."),
        h("span", { class: "grow" }),
        h("select", { "aria-label": "Detail", onchange: (e) => { everything = e.target.value === "all"; ctx.render(); } },
          h("option", { value: "key" }, "Events and turning points"),
          h("option", { value: "all", selected: everything }, "Everything learned")))),
    chapters.length ? chapters.map((n) => chapterBlock(ctx, n, byChapter.get(n).sort((a, b) => a.id - b.id)))
      : empty("No events are known at this chapter."));
}

// Theories and notes

export function thoughtsView(ctx) {
  const { theories, notes } = ctx.world;
  const fate = { current: "Still open", changed: "No longer applies", corrected: "Disproved" };
  return h("div", { class: "columns" },
    section("Theories", theories.length ? h("ul", { class: "records" }, theories.map((a) =>
      h("li", { class: "record" }, h("div", {}, sentence(ctx, a, true), " ", h("span", { class: "mark" }, fate[a.state])), ch(a.known_from), tools(ctx, entryOf(ctx, a.subject), a))))
      : empty("No theories yet. Add one from the entry it is about.")),
    section("Notes", h("p", {}, h("button", { onclick: () => noteForm(ctx) }, "Add note")),
      notes.length ? noteList(ctx, [...notes].reverse()) : empty("No notes yet.")));
}

// Chapters

export function chaptersView(ctx) {
  const chapters = ctx.world.chapters.filter((c) => c.title || c.body);
  return h("div", { class: "reading" },
    h("header", { class: "page-head row" }, h("h1", {}, "Chapters"), h("span", { class: "grow" }),
      h("button", { onclick: () => chapterForm(ctx) }, "Add chapter")),
    chapters.length ? chapters.map((c) => h("details", {}, h("summary", {}, ch(c.number), " ", c.title || "Untitled"),
      c.body ? c.body.split(/\n+/).map((p) => h("p", {}, p)) : empty("No text stored."),
      h("button", { class: "quiet", onclick: () => chapterForm(ctx, c) }, "Edit")))
      : empty("Record chapter titles, or paste text you are allowed to keep."));
}
