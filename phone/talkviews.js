// Talking about a story, and deciding on what an assistant suggested. Everything shown belongs to the chosen point or before.

import { amend, drop, reject, reopen, review, take, undoTake } from "./codex.js";
import { at, enter, pointBar } from "./codexviews.js";
import { BASES, ENTRY_KINDS, MODES, findEntry, sentence } from "./knowledge.js";
import { ago, fold, matches, readNumber } from "./model.js";
import { STATES, nameOf, withNeeds } from "./review.js";
import { TOPICS, aboutOf, waiting } from "./talk.js";
import { answerSheet, askSheet, follow, pasteAnswer, pasteSuggestions, presets, reviewLink, suggestSheet, suggestionsSheet, talkLink, thoughtSheet } from "./talksheets.js";
import { attempt, chips, field, form, h, icon, sheet, toast } from "./ui.js";

const seen = { id: null, topic: "all", query: "", most: 30 };
const section = (name, ...content) => h("section", {}, h("h2", {}, name), content);
const when = (known, d) => `${at(known, d.at)} · ${ago(d.createdAt, new Date())}`;
const gone = (back, words) => ({ title: "Not here", back, content: h("p", { class: "none" }, words) });

export function talkView(id, discussionId, redraw) {
  const { early, title, known, go } = enter(id, redraw);
  if (early) return early;
  if (discussionId !== undefined) return discussion(id, known, discussionId);
  if (seen.id !== id) Object.assign(seen, { id, topic: "all", query: "", most: 30 });
  const pending = known.batches.filter((b) => !b.items.length || b.items.some((p) => p.state === "pending")), open = known.discussions.filter(waiting), kept = known.discussions.filter((d) => !waiting(d));
  return { title: title.title, back: `#/title/${encodeURIComponent(id)}`, actions: [h("button", { class: "round", "aria-label": "Write down your thoughts", onclick: () => thoughtSheet(id, known, {}) }, icon("journal"))], content: [
    pointBar(known, go),
    (open.length > 0 || pending.length > 0) && section("Carry on", h("ul", { class: "rows" },
      open.map((d) => row(talkLink(id, d.id), d.question, `Waiting for an answer · ${when(known, d)}`)),
      pending.map((b) => row(reviewLink(id, b.id), b.items.length ? `${b.items.filter((p) => p.state === "pending").length} suggestions to decide` : b.material, `${b.items.length ? "Suggestions" : "Waiting for suggestions"} · ${when(known, b)}`)))),
    section("Talk with an assistant", h("div", { class: "topics" }, Object.entries(TOPICS).map(([k, [name, about]]) => h("button", { onclick: () => askSheet(id, known, { topic: k }) }, h("strong", {}, name), h("small", {}, about))),
      h("button", { onclick: () => suggestSheet(id, known) }, h("strong", {}, "Find things to record"), h("small", {}, "Suggestions for the codex")))),
    presets().length > 0 && section("Questions you kept", h("ul", { class: "rows" }, presets().map((p) => h("li", {}, h("button", { class: "record", onclick: () => askSheet(id, known, { topic: p.topic, words: p.text }) }, h("strong", {}, p.text), h("small", {}, TOPICS[p.topic][0])))))),
    kept.length > 0 && section("Saved", saved(id, known, kept))] };
}

const row = (href, words, small) => h("li", {}, h("a", { href }, h("span", {}, h("strong", {}, words), h("small", {}, small))));

function saved(id, known, kept) {
  const list = h("div", {}), topics = Object.fromEntries(Object.entries(TOPICS).filter(([k]) => kept.some((d) => d.topic === k)).map(([k, [name]]) => [k, name]));
  const draw = () => {
    const found = kept.filter((d) => (seen.topic === "all" || d.topic === seen.topic) && matches(seen.query, d.question, d.body, aboutOf(known.view, d)?.name ?? "")).sort((a, b) => b.at - a.at || b.createdAt.localeCompare(a.createdAt)), some = found.slice(0, seen.most);
    list.replaceChildren(...[...new Set(some.map((d) => d.at))].flatMap((n) => [h("h3", {}, at(known, n)), h("ul", { class: "rows" }, some.filter((d) => d.at === n).map((d) =>
      row(talkLink(id, d.id), d.question || d.body, [d.kind === "reflection" ? "Your thoughts" : null, TOPICS[d.topic][0], ago(d.createdAt, new Date())].filter(Boolean).join(" · "))))]),
    ...(found.length > some.length ? [h("button", { class: "wide", onclick: () => { seen.most += 50; draw(); } }, "Show more")] : []), ...(found.length ? [] : [h("p", { class: "none" }, "Nothing matches.")]));
  };
  if (!topics[seen.topic]) seen.topic = "all";
  draw();
  return [kept.length > 5 && h("div", { class: "find" }, h("input", { type: "search", enterkeyhint: "search", placeholder: "Search what was said", "aria-label": "Search discussions", value: seen.query, oninput: (e) => { seen.query = e.target.value; draw(); } })),
    Object.keys(topics).length > 1 && chips("Topic", { all: "All", ...topics }, seen.topic, (k) => { seen.topic = k; draw(); }), list];
}

function discussion(id, known, discussionId) {
  const back = talkLink(id), d = known.discussions.find((x) => x.id === discussionId);
  if (!d) return gone(back, `There is no such discussion ${known.now ? "here" : `at ${at(known, known.at)}`}.`);
  const about = aboutOf(known.view, d), thoughts = known.discussions.filter((x) => x.parent === d.id && x.kind === "reflection"), parent = known.discussions.find((x) => x.id === d.parent), mine = d.kind === "reflection";
  const remove = () => attempt(async () => { const undo = await drop(id, "discussions", d.id); location.hash = back; toast("Deleted.", "Undo", undo); });
  return { title: "", back, content: [
    h("div", {}, h("h1", { class: "asked" }, mine ? "Your thoughts" : d.question), h("p", { class: "hint" }, `${TOPICS[d.topic][0]}${about ? `, ${about.name}` : ""} · ${when(known, d)}`)),
    parent && h("div", { class: "links" }, h("a", { href: talkLink(id, parent.id) }, mine ? "The discussion" : "The question before")),
    waiting(d) ? h("div", { class: "notice" }, h("p", {}, "The text is copied. Paste it into your assistant, then bring the answer back."), h("button", { class: "primary wide", onclick: () => pasteAnswer(id, known, d) }, "Paste the answer"),
      h("button", { class: "wide", onclick: () => answerSheet(id, known, d) }, "Paste by hand"),
      h("button", { class: "wide", onclick: () => askSheet(id, known, { topic: d.topic, entry: about ?? null, words: d.question, again: d.id }) }, "Copy it again"))
      : h("p", { class: "words said" }, d.body),
    ...thoughts.map((t) => h("section", {}, h("header", {}, h("h2", {}, "Your thoughts"), h("button", { class: "text", onclick: () => thoughtSheet(id, known, { before: t, parent: d }) }, "Edit")), h("p", { class: "words" }, t.body), h("p", { class: "hint" }, when(known, t)))),
    !waiting(d) && h("div", { class: "pair" }, h("button", { onclick: () => follow(id, known, d) }, mine ? "Discuss this" : "Follow up"), !mine && h("button", { onclick: () => thoughtSheet(id, known, { parent: d }) }, "Add thoughts")),
    !waiting(d) && h("button", { class: "wide", onclick: () => (mine ? thoughtSheet(id, known, { before: d }) : answerSheet(id, known, d)) }, mine ? "Edit" : "Edit the answer"),
    h("button", { class: "danger", onclick: remove }, "Delete")] };
}

// Suggestions

export function reviewView(id, batchId, redraw) {
  const { early, known } = enter(id, redraw), back = talkLink(id);
  if (early) return early;
  const found = review(id, batchId, known.at);
  if (!found) return gone(back, "These suggestions are not here.");
  const { batch, then, items } = found, where = at(known, batch.at), pending = items.filter((p) => p.state === "pending"), decided = items.filter((p) => p.state !== "pending"), ready = pending.filter((p) => p.ready);
  const remove = h("button", { class: "danger", onclick: () => attempt(async () => { const undo = await drop(id, "batches", batch.id); location.hash = back; toast("Deleted. What you added to the codex stays.", "Undo", undo); }) }, items.length ? "Delete this list" : "Delete");
  const head = h("div", {}, h("h1", {}, "Suggestions"), h("p", { class: "hint" }, `From ${where} · ${ago(batch.createdAt, new Date())}`));
  if (!items.length) {
    return { title: "", back, content: [head, h("div", { class: "notice" }, h("p", {}, "The text is copied. Paste it into your assistant, then bring the answer back."), h("button", { class: "primary wide", onclick: () => pasteSuggestions(id, batch) }, "Paste the answer"),
      h("button", { class: "wide", onclick: () => suggestionsSheet(id, batch) }, "Paste by hand"),
      h("button", { class: "wide", onclick: () => suggestSheet(id, known, batch) }, "Change or copy it again")), section("Your summary", h("p", { class: "words" }, batch.material)), remove] };
  }
  const act = (words, work) => () => attempt(async () => toast(words, "Undo", await work()));
  const card = (p) => suggestion(id, known, batch, then, items, p, act);
  return { title: "", back, content: [head,
    pending.length > 0 && h("p", { class: "hint" }, "An assistant wrote these. Compare them with what you read. What you add stays marked Unverified until you say you checked it."),
    pending.length > 1 && h("div", { class: "pair" }, ready.length > 0 && h("button", { class: "primary", onclick: act(`Added ${ready.length}.`, () => take(id, batch.id, ready.map((p) => p.key))) }, `Add ${ready.length === pending.length ? "all" : "the"} ${ready.length} clear`), h("button", { onclick: act("Rejected.", () => reject(id, batch.id, pending.map((p) => p.key))) }, "Reject all")),
    pending.length ? h("ul", { class: "entries" }, pending.map(card)) : h("p", { class: "none" }, "Everything here is decided."),
    decided.length > 0 && h("details", { open: !pending.length }, h("summary", {}, `Decided (${decided.length})`), h("ul", { class: "entries" }, decided.map(card))),
    h("details", {}, h("summary", {}, "Your summary"), h("p", { class: "words" }, batch.material)), remove] };
}

const nameIn = (then, items, ref) => (ref.id !== undefined ? findEntry(then, ref.id)?.name ?? "something no longer here" : ref.key !== undefined ? items.find((p) => p.key === ref.key)?.data.name ?? ref.key : `“${ref.name}”`);
const WHAT = { name: "Other name", fact: "Fact", relationship: "Connection", identity: "Same person or thing" };

function words(then, items, p) {
  const { data } = p, who = (ref) => h("strong", {}, nameIn(then, items, ref));
  if (p.kind === "entity") return [h("strong", {}, data.name), data.description && `: ${data.description}`];
  if (p.kind === "name") return [who(data.subject), data.predicate === "primary" ? " is now known as " : " is also called ", h("strong", {}, data.value)];
  if (p.kind === "identity") return [who(data.subject), " is really ", who(data.object)];
  return p.kind === "fact" ? [who(data.subject), `, ${data.predicate}: ${data.value}`] : [who(data.subject), ` ${data.predicate} `, who(data.object), data.value && `: ${data.value}`];
}
const linked = (then, items, l) => { const r = l.record !== undefined && then.records.get(l.record), other = l.key !== undefined && items.find((p) => p.key === l.key); return `${MODES[l.mode]}: ${r ? sentence(then, r) : other ? nameOf(other) : "a record that is no longer here"}`; };

function suggestion(id, known, batch, then, items, p, act) {
  const { data } = p, change = (value) => act("Changed.", () => amend(id, batch.id, p.key, value)), also = p.state === "pending" ? withNeeds(items, [p.key]).filter((k) => k !== p.key).map((k) => items.find((x) => x.key === k)) : [];
  const facts = [p.kind === "entity" ? (data.existing === null ? `New ${ENTRY_KINDS[data.kind][0].toLowerCase()}` : `Adds to ${findEntry(then, data.existing)?.name ?? "an entry"}`) : WHAT[p.kind], data.basis && BASES[data.basis], data.known_from !== batch.at && at(known, data.known_from), p.state !== "pending" && STATES[p.state]];
  return h("li", { class: "card" }, h("p", {}, words(then, items, p)), h("small", {}, facts.filter(Boolean).join(" · ")), data.quote && h("p", { class: "quote" }, data.quote),
    (data.links ?? []).map((l) => h("p", { class: "quote" }, linked(then, items, l))),
    p.problems.map((t) => h("p", { class: "error" }, t)), p.warnings.map((t) => h("p", { class: "warn" }, t)),
    p.duplicates.filter((d) => d.usable).map((d) => h("button", { class: "primary wide", onclick: change({ existing: d.id }) }, `It is ${d.name}`)),
    also.length > 0 && !p.problems.length && h("small", {}, `Also adds ${also.map(nameOf).join(", ")}.`),
    p.state === "pending" ? h("div", { class: "pair" }, h("button", { class: p.duplicates.some((d) => d.usable) ? "" : "primary", disabled: p.problems.length > 0 || also.some((x) => x.problems.length), "aria-label": `Add ${nameOf(p)}`, onclick: act("Added.", () => take(id, batch.id, [p.key])) }, "Add"),
      h("button", { "aria-label": `Edit ${nameOf(p)}`, onclick: () => editSheet(id, known, batch, then, items, p) }, "Edit"), h("button", { "aria-label": `Reject ${nameOf(p)}`, onclick: act("Rejected.", () => reject(id, batch.id, [p.key])) }, "Reject"))
      : h("button", { class: "wide", onclick: p.state === "accepted" ? act("Taken back.", () => undoTake(id, batch.id, p.key)) : act("Back on the list.", () => reopen(id, batch.id, [p.key])) }, p.state === "accepted" ? "Take back" : "Decide again"));
}

function editSheet(id, known, batch, then, items, p) {
  const { data } = p, now = { kind: data.kind, basis: data.basis, predicate: data.predicate, links: [...(data.links ?? [])] }, input = (value) => h("input", { autocomplete: "off", value }), area = (value) => h("textarea", { rows: 3, value });
  const others = items.filter((x) => x.kind === "entity" && x !== p && ["pending", "accepted"].includes(x.state)), list = h("datalist", { id: "review-names" }, [...then.entries.flatMap((e) => [e.name, ...e.aliases]), ...others.map((x) => x.data.name)].map((n) => h("option", { value: n })));
  const who = (ref) => h("input", { autocomplete: "off", list: "review-names", value: ref ? (ref.name ?? nameIn(then, items, ref)) : "" });
  const ref = (box, before) => {
    if (before && box.value === (before.name ?? nameIn(then, items, before)) && before.name === undefined) return before;
    const wanted = fold(box.value.trim()), exact = then.entries.filter((e) => fold(e.name) === wanted), entry = exact.length === 1 ? exact[0] : then.entries.find((e) => e.aliases.some((a) => fold(a) === wanted)), made = others.find((x) => fold(x.data.name) === wanted);
    if (exact.length > 1) throw new Error(`Several entries are called ${box.value.trim()}. Merge or rename them first.`);
    if (!entry && !made) throw new Error(`Nothing you know at ${at(known, batch.at)} is called “${box.value.trim()}”. Choose from the list.`);
    return entry ? { id: entry.id } : { key: made.key };
  };
  const point = h("input", { inputmode: "decimal", autocomplete: "off", value: data.known_from }), entity = p.kind === "entity", name = input(data.name), about = area(data.description), same = who(data.existing === null || !entity ? null : { id: data.existing });
  const subject = who(data.subject), object = who(data.object), label = input(data.predicate), text = area(data.value);
  sheet("Edit suggestion", (close) => form("Save", async () => {
    const n = readNumber(point.value), base = { known_from: n };
    if (n === undefined || n === null) throw new Error("The point must be a number, such as 12.");
    const next = entity ? { ...base, name: name.value, description: about.value, kind: now.kind, existing: same.value.trim() ? ref(same, data.existing === null ? null : { id: data.existing }).id ?? null : null }
      : { ...base, subject: ref(subject, data.subject), ...(data.object && { object: ref(object, data.object) }), ...(p.kind === "name" ? { predicate: now.predicate } : p.kind !== "identity" && { predicate: label.value }), ...(p.kind !== "identity" && { value: text.value }), ...(data.basis && { basis: now.basis, links: now.links }) };
    const undo = await amend(id, batch.id, p.key, next);
    close(); toast("Changed.", "Undo", undo);
  }, list, entity ? [field("Name", name), h("div", { class: "field" }, h("span", { class: "label" }, "What is it?"), chips("What is it?", Object.fromEntries(Object.entries(ENTRY_KINDS).map(([k, [one]]) => [k, one])), now.kind, (k) => { now.kind = k; })), field("Description", about), field("Already in the codex as (optional)", same)]
    : [field("Who or what?", subject), p.kind !== "name" && p.kind !== "identity" && field("Label", label), data.object && field(p.kind === "identity" ? "Is really" : "Connected to", object), p.kind !== "identity" && field(p.kind === "name" ? "Name" : p.kind === "fact" ? "Text" : "More (optional)", text),
      p.kind === "name" && chips("Which name?", { alias: "Another name", primary: "The main name from here" }, now.predicate, (k) => { now.predicate = k; }),
      data.basis && h("div", { class: "field" }, h("span", { class: "label" }, "How sure is it?"), chips("How sure is it?", BASES, now.basis, (k) => { now.basis = k; })),
      now.links.map((l) => { const box = h("input", { type: "checkbox", checked: true, onchange: () => { now.links = box.checked ? [...now.links, l] : now.links.filter((x) => x !== l); } }); return h("label", { class: "switch" }, h("span", {}, linked(then, items, l)), box); })],
  field(`Learned at ${known.unit}`, point, `Up to ${batch.at}, where this came from.`)), () => true);
}
