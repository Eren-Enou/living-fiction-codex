// The tabs of a world. Each takes ctx and returns elements. ctx.world holds only gated knowledge.

import { ago, api, attempt, h, toast } from "./dom.js";
import { KINDS, assertionForm, describe, entryForm, noteForm, remove } from "./forms.js";
import { choose, graph } from "./graph.js";
import { duplicateNote, mergeForm } from "./manage.js";
import { coverage } from "./onboard.js";

const entryOf = (ctx, id) => ctx.world.byId.get(id);
// Something written down at a checkpoint was learned by then, not then.
const joint = (ctx, n) => ctx.world.checkpoints.some((c) => c.chapter === n && c.since < n);
const ch = (ctx, n) => joint(ctx, n) ? h("span", { class: "ch", title: `At or before chapter ${n}` }, `by ch ${n}`) : h("span", { class: "ch", title: `Chapter ${n}` }, `ch ${n}`);
const doubt = (e) => e.unsure && h("span", { class: "mark" }, "unverified");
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

function section(title, ...content) {
  return h("section", {}, h("h2", {}, title), ...content);
}

// Refresher

export function refresherView(ctx) {
  const { world, fiction } = ctx, r = ctx.view;
  if (!world.entries.length && !world.has_notes) return firstSteps(ctx);
  const entries = (ids) => ids.map((id) => entryOf(ctx, id));
  const list = (ids) => h("ul", { class: "gists" }, entries(ids).map((e) =>
    h("li", {}, h("a", { href: ctx.href("codex", e.id) }, e.name), h("p", {}, e.gist, " ", doubt(e)))));
  const people = entries(r.characters);
  const finished = world.chapters.find((c) => c.number === fiction.current_chapter)?.title;

  return h("div", { class: "refresher" },
    h("header", { class: "page-head" },
      h("h1", {}, world.chapter === fiction.current_chapter ? "Where you left off" : `The story as of chapter ${world.chapter}`),
      h("p", { class: "muted" }, `The last chapter you finished is ${fiction.current_chapter}${finished ? `, ${finished}` : ""}. You updated it ${ago(fiction.last_read_at)}.`),
      world.processing.to_review > 0 && h("p", {}, h("a", { href: ctx.href("review") }, `${world.processing.to_review} proposals to review`)),
      world.chapter === fiction.current_chapter && continueRow(ctx),
      coverage(ctx)),
    h("div", { class: "columns" },
      h("div", {},
        recap(ctx, r),
        section(r.since > 0 ? `Since chapter ${r.since}` : "So far",
          r.developments.length ? r.developments.map((d) => chapterBlock(ctx, d.chapter, d.records, d.more)) : empty("Nothing new was recorded in these chapters.")),
        r.relationships.length > 0 && section("How things stand", h("ul", { class: "plain" },
          r.relationships.map((a) => h("li", {}, sentence(ctx, a), " ", a.status !== "verified" && marks(a)))))),
      h("div", {},
        people.length > 0 && section("People to remember", h("ul", { class: "gists" }, people.map((e) =>
          h("li", {}, h("a", { href: ctx.href("codex", e.id) }, e.name),
            e.aliases.length > 0 && h("span", { class: "muted" }, ` also ${e.aliases.join(", ")}`),
            h("p", {}, e.gist, " ", doubt(e)))))),
        section("Open mysteries", r.mysteries.length ? [list(r.mysteries), r.more_mysteries > 0 && h("p", { class: "muted" }, h("a", { href: ctx.href("codex") }, `and ${r.more_mysteries} more in the codex`))] : empty("No open mysteries recorded.")),
        r.theories.length > 0 && section("Your theories", h("ul", { class: "plain" }, r.theories.map((a) => h("li", {}, sentence(ctx, a, true), " ", ch(ctx, a.known_from))))),
        r.mechanics.length > 0 && section("How this world works", list(r.mechanics)),
        r.notes.length > 0 && section("Your notes", noteList(ctx, r.notes)))));
}

// Straight back to the story: the page of the last chapter read, which leads on to the next.
function continueRow(ctx) {
  const last = ctx.world.chapters.find((c) => c.number === ctx.fiction.current_chapter)?.source_url;
  return (last || ctx.fiction.source_url) && h("div", { class: "row" }, h("a", { class: "button", href: last || ctx.fiction.source_url, target: "_blank", rel: "noopener noreferrer" },
      last ? `Open chapter ${ctx.fiction.current_chapter} ↗` : "Open the story ↗"));
}

function recap(ctx, r) {
  const last = [...ctx.world.checkpoints].reverse().find((c) => c.recap);
  return last && h("section", {}, h("details", { class: "recap", open: last.chapter >= r.since }, h("summary", {}, `Your recap by chapter ${last.chapter}`), h("p", {}, last.recap)));
}

function firstSteps(ctx) {
  const { chapter } = ctx.world, now = ctx.fiction.current_chapter;
  if (ctx.past) return h("div", { class: "blank" }, h("h1", {}, "Nothing recorded by this chapter"), coverage(ctx));
  if (chapter > 0) {
    return h("div", { class: "blank" }, h("h1", {}, "Nothing recorded yet"),
      h("p", {}, `You have read to chapter ${now}. Write down what you know so far, or simply carry on from chapter ${now + 1}.`),
      h("div", { class: "row" }, h("a", { class: "button primary", href: ctx.latest("start") }, "Write down what you know"),
        h("a", { class: "button", href: ctx.latest("chapters", now + 1) }, `Log chapter ${now + 1}`),
        h("a", { class: "button", href: ctx.latest("import") }, "Import chapters")));
  }
  return h("div", { class: "blank" },
    h("h1", {}, "You have not started this one yet"),
    h("p", {}, "Add the people, places and questions you want to remember. Each is dated by chapter, so you can return to any point without spoilers."),
    h("div", { class: "row" }, h("a", { class: "button primary", href: ctx.latest("chapters", 1) }, "Log chapter 1"),
      h("a", { class: "button", href: ctx.latest("import") }, "Import chapters"),
      h("button", { onclick: () => entryForm(ctx) }, "Add an entry")));
}

function chapterBlock(ctx, number, records, more = 0) {
  const title = ctx.world.chapters.find((c) => c.number === number)?.title;
  return h("div", { class: "chapter-block" },
    h("h3", {}, `${joint(ctx, number) ? "By chapter" : "Chapter"} ${number}`, title && h("span", { class: "muted" }, ` ${title}`)),
    h("ul", { class: "plain" }, records.map((a) => h("li", { class: a.supersedes.length ? "turn" : "" }, eventOr(ctx, a)))),
    more > 0 && h("p", { class: "muted" }, h("a", { href: ctx.href("timeline") }, `and ${more} more`)));
}

function eventOr(ctx, a) {
  const entry = entryOf(ctx, a.subject);
  return a.kind === "name" && a.known_from === entry.introduced_in
    ? [h("strong", {}, entryLink(ctx, entry.id))] : [sentence(ctx, a, true), "\u00a0", marks(a)];
}

// Codex

let kindFilter = "all", nameFilter = "";

const matches = (e) => [e.name, ...e.aliases].join("\n").toLowerCase().includes(nameFilter.trim().toLowerCase());
function narrow(list) {
  list.querySelectorAll("li").forEach((li) => { li.hidden = !li.dataset.names.includes(nameFilter.trim().toLowerCase()); });
  list.querySelectorAll(".group").forEach((g) => { g.hidden = !g.querySelector("li:not([hidden])"); });
}

export function codexView(ctx) {
  const { world } = ctx;
  if (!world.entries.length) return firstSteps(ctx);
  const entry = ctx.view;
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
      world.entries.length > 1 && h("p", { class: "small" }, h("a", { href: ctx.href("duplicates") }, "Check for duplicates")),
      world.entries.length > 12 && h("input", { type: "search", placeholder: "Filter entries", "aria-label": "Filter entries by name", value: nameFilter,
        oninput: (e) => { nameFilter = e.target.value; narrow(e.target.closest("aside")); } }),
      shown.map((k) => h("div", { class: "group" }, h("h2", {}, KINDS[k][1]),
        h("ul", {}, world.entries.filter((e) => e.kind === k).map((e) =>
          h("li", { "data-names": [e.name, ...e.aliases].join("\n").toLowerCase(), hidden: !matches(e) }, h("a", { href: ctx.href("codex", e.id), "aria-current": entry?.id === e.id && "page" }, e.name,
            e.resolved && h("span", { class: "mark ok" }, "solved")))))))),
    h("article", {}, entry ? entryPage(ctx, entry)
      : empty(ctx.entryId ? `You have not met this entry by chapter ${world.chapter}.` : "Choose an entry to read what you know about it.")));
}

function entryPage(ctx, entry) {
  const current = entry.history.filter((a) => a.state === "current"), known = current.filter((a) => a.basis !== "theory");
  const facts = known.filter((a) => a.kind === "fact"), theories = current.filter((a) => a.basis === "theory");
  const ties = known.filter((a) => a.kind === "relationship" && a.subject !== a.object);
  const { notes } = entry;
  const add = (type) => () => assertionForm(ctx, entry, type);
  const line = (a) => h("li", { class: "record" }, h("div", {}, sentence(ctx, a), "\u00a0", marks(a), a.source_note && h("q", {}, a.source_note.replace(/^[“"]|[”"]$/g, ""))), ch(ctx, a.known_from), tools(ctx, entry, a));

  return [
    h("a", { class: "back", href: ctx.href("codex") }, "← All entries"),
    h("header", { class: "page-head" },
      h("p", { class: "muted" }, `${KINDS[entry.kind][0]}, ${joint(ctx, entry.introduced_in) ? "met by" : "introduced in"} chapter ${entry.introduced_in}`),
      h("h1", {}, entry.name),
      entry.aliases.length > 0 && h("p", {}, "Also known as ", entry.aliases.join(", ")),
      h("div", { class: "row" },
        h("button", { onclick: add("fact") }, "Add fact"), h("button", { onclick: add("relationship") }, "Add relationship"),
        h("button", { onclick: add("name") }, "Add name"), h("button", { onclick: add("theory") }, "Add theory"),
        h("button", { onclick: () => noteForm(ctx, entry) }, "Add note"),
        h("details", { class: "menu" }, h("summary", {}, "More"), h("div", {},
          h("button", { onclick: add("identity") }, "Reveal identity"),
          h("button", { onclick: () => entryForm(ctx, entry) }, "Edit entry"),
          h("button", { onclick: () => mergeForm(ctx, entry) }, "Merge a duplicate"),
          h("button", { class: "danger", onclick: () => remove(ctx, "entries", entry.id, entry.name) }, "Delete entry")))),
      duplicateNote(ctx, entry)),
    section("What you know", facts.length ? h("ul", { class: "records" }, facts.map(line)) : empty("No facts recorded yet.")),
    ties.length > 0 && section("Relationships", h("ul", { class: "records" }, ties.map(line))),
    theories.length > 0 && section("Theories", h("ul", { class: "records" }, theories.map(line))),
    notes.length > 0 && section("Your notes", noteList(ctx, notes)),
    section("How this knowledge changed", h("ol", { class: "history" }, entry.history.map((a) => historyLine(ctx, entry, a)))),
  ];
}

function historyLine(ctx, entry, a) {
  const by = a.superseded_by.map((id) => entry.history.find((x) => x.id === id)).filter(Boolean)[0];
  const fate = a.state === "changed" ? "No longer true" : a.state === "corrected" ? "Turned out to be false" : null;
  return h("li", { class: `record ${a.state}` }, ch(ctx, a.known_from),
    h("div", {}, h("span", { class: "what" }, sentence(ctx, a)), " ", marks(a),
      fate && h("p", { class: "fate" }, by ? `${fate} as of chapter ${by.known_from}: ${describe(ctx.world, by)}` : fate)),
    tools(ctx, entry, a));
}

function tools(ctx, entry, a) {
  const type = a.basis === "theory" && a.kind === "fact" ? "theory" : a.kind;
  // Editing happens from the record's own side, so "A mentors B" is never reversed.
  const owner = entryOf(ctx, a.subject);
  const { linked } = ctx.view;
  const others = [...a.supersedes, ...a.conflicts_with].filter((id) => linked[id]);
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
    a.basis === "narrative" && a.status === "unverified" && h("button", { onclick: () => attempt(async () => {
      await api("PATCH", `/fictions/${ctx.fiction.id}/assertions/${a.id}`, { status: "verified" });
      ctx.reload();
    }) }, "Mark verified"),
    a.kind !== "name" && a.kind !== "identity" && a.state === "current" &&
      h("button", { onclick: () => assertionForm(ctx, owner, a.kind, null, a) }, "Replace from a later chapter"),
    others.map((id) => h("button", { onclick: () => unlink(id) }, `Unlink from “${describe(ctx.world, linked[id]).slice(0, 40)}”`)),
    h("button", { class: "danger", onclick: () => remove(ctx, "assertions", a.id, "record") }, "Delete")));
}

function noteList(ctx, notes) {
  return h("ul", { class: "notes" }, notes.map((n) => h("li", {}, h("p", {}, n.body),
    h("div", { class: "row small" }, ch(ctx, n.chapter), n.entry && entryLink(ctx, n.entry), h("span", { class: "grow" }),
      h("button", { class: "quiet", onclick: () => noteForm(ctx, null, n) }, "Edit"),
      h("button", { class: "quiet", onclick: () => remove(ctx, "notes", n.id, "note") }, "Delete")))));
}

// Relationships

const LISTED = 100;

export function relationshipsView(ctx) {
  const { world } = ctx, { relationships } = ctx.view;
  const panel = h("div", { class: "graph-panel", "aria-live": "polite" });
  const picture = h("div", {});
  const about = h("p", { class: "muted" });
  const met = new Set(relationships.flatMap((a) => [a.subject, a.object]));

  const list = (id, all) => {
    const ties = id ? relationships.filter((a) => a.subject === id || a.object === id) : relationships;
    panel.replaceChildren(
      h("h2", {}, id ? entryLink(ctx, id) : "All current relationships"),
      h("ul", { class: "plain" }, (all ? ties : ties.slice(0, LISTED)).map((a) => h("li", {}, sentence(ctx, a), " ", ch(ctx, a.known_from)))),
      ...(ties.length > LISTED && !all ? [h("button", { onclick: () => list(id, true) }, `Show all ${ties.length}`)] : []));
  };
  // focus: the entry the picture is drawn around, when there are too many to draw at once.
  const draw = (focus) => {
    const { nodes, total } = choose(world.entries, relationships, focus);
    about.textContent = nodes.length === total ? "Select someone to see only their ties; drag to rearrange."
      : focus ? `${world.byId.get(focus).name} and the ${nodes.length - 1} most connected of their ties.`
        : `The ${nodes.length} most connected of ${total}. Choose someone to see the picture around them.`;
    picture.replaceChildren(graph(nodes, relationships, (id) => list(id ?? focus)));
    list(focus);
  };
  if (met.size) draw(null);
  const names = new Map(world.entries.filter((e) => met.has(e.id)).map((e) => [e.name.toLowerCase(), e.id]));
  return h("div", {},
    h("header", { class: "page-head" }, h("h1", {}, "Relationships"),
      h("p", { class: "muted" }, `As they stand at chapter ${world.chapter}.`), coverage(ctx), about,
      met.size > 12 && h("div", { class: "row" },
        h("input", { list: "graph-names", placeholder: "Show ties around…", "aria-label": "Show ties around", autocomplete: "off",
          oninput: (e) => { const id = names.get(e.target.value.trim().toLowerCase()); if (id || !e.target.value) draw(id ?? null); } }),
        h("datalist", { id: "graph-names" }, world.entries.filter((e) => met.has(e.id)).map((e) => h("option", { value: e.name }))))),
    met.size ? [h("div", { class: "graph-layout" }, picture, panel),
      h("p", { class: "legend muted" }, h("i", { class: "circle" }), "Character ", h("i", { class: "square" }), "Faction ", h("i", { class: "diamond" }), "Location ", h("i", { class: "dot" }), "Other")]
      : empty("No relationships are known at this chapter. Add one from an entry in the codex."));
}

// Timeline

export function timelineView(ctx) {
  const { chapters, earlier } = ctx.view, { all, before } = ctx.extras;
  const ask = (more) => ctx.ask(Object.fromEntries(Object.entries({ all, before, ...more }).filter(([, v]) => v)));
  return h("div", { class: "timeline" },
    h("header", { class: "page-head" }, h("h1", {}, "Timeline"),
      h("div", { class: "row" }, h("p", { class: "muted" }, "In the order you learned it."),
        h("span", { class: "grow" }),
        h("select", { "aria-label": "Detail", onchange: (e) => ask({ all: e.target.value, before: null }) },
          h("option", { value: "" }, "Events and turning points"),
          h("option", { value: "1", selected: Boolean(all) }, "Everything learned"))),
      h("div", { class: "row" }, earlier && h("button", { onclick: () => ask({ before: chapters[0].chapter }) }, `Before chapter ${chapters[0].chapter}`),
        before && h("button", { onclick: () => ask({ before: null }) }, "Latest")), coverage(ctx)),
    chapters.length ? chapters.map((c) => chapterBlock(ctx, c.chapter, c.records))
      : empty("No events are known at this chapter."));
}

// Theories and notes

export function thoughtsView(ctx) {
  const { theories, notes } = ctx.view;
  const fate = { current: "Still open", changed: "No longer applies", corrected: "Disproved" };
  return h("div", { class: "columns" },
    section("Theories", theories.length ? h("ul", { class: "records" }, theories.map((a) =>
      h("li", { class: "record" }, h("div", {}, sentence(ctx, a, true), " ", h("span", { class: "mark" }, fate[a.state])), ch(ctx, a.known_from), tools(ctx, entryOf(ctx, a.subject), a))))
      : empty("No theories yet. Add one from the entry it is about.")),
    section("Notes", h("p", {}, h("button", { onclick: () => noteForm(ctx) }, "Add note")),
      notes.length ? noteList(ctx, [...notes].reverse()) : empty("No notes yet.")));
}
