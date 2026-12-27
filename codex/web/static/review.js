// The review queue. Proposals come from extraction and are not knowledge until accepted.

import { api, attempt, h, openForm, toast } from "./dom.js";
import { nextToProcess } from "./chapter.js";
import { BASIS, KINDS, LINK_OPTIONS, describe } from "./forms.js";

const GROUPS = [["entity", "New entries"], ["name", "Names"], ["identity", "Identity reveals"], ["fact", "Facts"], ["relationship", "Relationships"]];
const EFFECT = { changed: "No longer true", corrected: "Was never true", conflicts: "Conflicts with" };
const DECIDED = { accepted: "Accepted", rejected: "Rejected", reversed: "Reversed" };

export function reviewView(ctx) {
  const { batches, batch } = ctx.view;
  const waiting = batches.filter((b) => b.counts.pending);
  const at = batches.findIndex((b) => b.id === batch?.id);
  const step = (b, label) => b && h("a", { href: ctx.href("review", b.id) }, label);
  return h("div", { class: "review" },
    h("header", { class: "page-head" }, h("h1", {}, "Review"),
      h("p", { class: "muted" }, "Suggestions from extraction. Nothing here is in your codex until you accept it, and accepted records stay unverified until you check them.")),
    !batches.length && h("p", { class: "empty" }, "Nothing to review. Open a chapter and choose Extract knowledge. ", h("a", { href: ctx.href("chapters") }, "Go to chapters")),
    batches.length > 0 && h("div", { class: "row" },
      h("select", { "aria-label": "Choose a batch", onchange: (e) => { if (e.target.value) location.hash = ctx.href("review", e.target.value); } },
        !batch && h("option", { value: "" }, "Everything is reviewed. Choose a batch to look back."),
        batches.map((b) => h("option", { value: b.id, selected: b.id === batch?.id }, `${batchTitle(ctx, b)}, ${tally(b)}`))),
      h("span", { class: "muted" }, waiting.length ? `${waiting.length} ${waiting.length === 1 ? "batch" : "batches"} to decide` : ""), h("span", { class: "grow" }),
      batch && [step(batches[at - 1], "Previous"), step(batches[at + 1], "Next")]),
    batch && h("section", { class: "batch" }, h("h2", {}, h("a", { href: ctx.href("chapters", batch.chapter) }, batchTitle(ctx, batch))), batchBody(ctx, batch)),
    batch && !batch.counts.pending && waiting.length > 0 && h("p", {}, h("a", { class: "button primary", href: ctx.href("review", waiting[0].id) }, `Review chapter ${waiting[0].chapter} next`)),
    !waiting.length && nextToProcess(ctx.world) !== undefined && h("p", {}, h("a", { class: "button primary", href: ctx.href("chapters", nextToProcess(ctx.world)) }, `Extract chapter ${nextToProcess(ctx.world)} next`)));
}

function batchTitle(ctx, batch) {
  const title = ctx.world.chapters.find((c) => c.number === batch.chapter)?.title;
  return `Chapter ${batch.chapter}${title ? `: ${title}` : ""}`;
}

const tally = (batch) => Object.entries({ pending: "to review", ...DECIDED }).filter(([state]) => batch.counts[state])
  .map(([state, label]) => `${batch.counts[state]} ${label.toLowerCase()}`).join(", ");

function decide(ctx, action, ids, message) {
  return attempt(async () => {
    await api("POST", `/fictions/${ctx.fiction.id}/proposals/${action}`, { ids });
    if (message) toast(message);
    // Stay on this batch, so what was just decided can still be changed.
    const here = ctx.href("review", ctx.view.batch.id);
    if (location.hash === here) ctx.reload(); else location.hash = here;
  });
}

function batchBody(ctx, batch) {
  const pending = batch.proposals.filter((p) => p.state === "pending");
  const ready = pending.filter((p) => p.ready), accepted = batch.proposals.some((p) => p.state === "accepted");
  const held = pending.length - ready.length;
  return [
    h("p", { class: "muted" }, `From the ${batch.extractor}.`, held > 0 && ` ${held} need${held === 1 ? "s" : ""} your decision before ${held === 1 ? "it" : "they"} can be accepted.`),
    h("div", { class: "row batch-actions" },
      ready.length > 0 && h("button", { class: "primary", "data-focus": `ready-${batch.id}`, onclick: () => decide(ctx, "accept", ready.map((p) => p.id), `Accepted ${ready.length}.`) }, `Accept ${ready.length} ready`),
      pending.length > 0 && h("button", { onclick: () => decide(ctx, "reject", pending.map((p) => p.id), `Rejected ${pending.length}. You can reconsider them.`) }, `Reject all ${pending.length}`),
      accepted && h("button", { onclick: () => openForm({
        title: "Reverse this batch?", submit: "Reverse",
        intro: "This removes what the batch added. Records you have edited or verified, and entries that other records or notes rely on, are kept. Anything it replaced becomes current again.",
        fields: [], onsubmit: async () => { await api("POST", `/fictions/${ctx.fiction.id}/batches/${batch.id}/reverse`); toast("Reversed."); ctx.reload(); },
      }) }, "Reverse accepted")),
    proposalGroups(ctx, batch, true),
  ];
}

// Also used, without actions, to preview a reply before it is imported.
export function proposalGroups(ctx, batch, actions = false) {
  return GROUPS.map(([kind, title]) => {
    const rows = batch.proposals.filter((p) => p.kind === kind);
    return rows.length > 0 && h("div", { class: "group" }, h("h3", {}, title), h("ul", { class: "records" }, rows.map((p) => row(ctx, batch, p, actions))));
  });
}

function nameOf(ctx, batch, ref) {
  if (ref.id) return ctx.world.own_names[ref.id] ?? "An entry no longer in the codex";
  if (ref.key) return batch.proposals.find((p) => p.key === ref.key && p.kind === "entity")?.data.name ?? ref.key;
  return `“${ref.name}”`;
}

function sentence(ctx, batch, p) {
  const d = p.data, who = (ref) => h("strong", {}, nameOf(ctx, batch, ref));
  if (p.kind === "entity") {
    return [h("strong", {}, d.name), h("span", { class: "muted" }, ` ${KINDS[d.kind][0].toLowerCase()}`), d.description && h("p", {}, d.description),
      d.existing && h("p", {}, "Adds to ", who({ id: d.existing }), ", who is already in the codex.")];
  }
  if (p.kind === "name") return [who(d.subject), d.predicate === "primary" ? " is now known as " : " is also called ", h("strong", {}, d.value)];
  if (p.kind === "identity") return [who(d.subject), " is really ", who(d.object)];
  if (p.kind === "relationship") return [who(d.subject), ` ${d.predicate} `, who(d.object), d.value && h("span", { class: "muted" }, ` (${d.value})`)];
  return [who(d.subject), " · ", h("span", { class: "label" }, d.predicate), " ", d.value];
}

function plain(ctx, batch, p) {
  if (p.kind === "entity") return p.data.name;
  const box = h("span", {}, sentence(ctx, batch, p));
  return box.textContent;
}

function targetText(ctx, batch, link) {
  if (link.key) { const p = batch.proposals.find((o) => o.key === link.key); return p ? plain(ctx, batch, p) : "a missing record"; }
  const a = batch.linked?.[link.record] ?? ctx.view.linked?.[link.record];
  return a ? describe(ctx.world, a) : "a record no longer in the codex";
}

// Everything this one cannot be accepted without.
function required(batch, p, found = new Set()) {
  for (const id of p.needs ?? []) if (!found.has(id)) { found.add(id); required(batch, batch.proposals.find((o) => o.id === id), found); }
  return [...found].map((id) => batch.proposals.find((o) => o.id === id));
}

function row(ctx, batch, p, actions) {
  const d = p.data, needs = p.state === "pending" ? required(batch, p) : [];
  const undecided = needs.filter((n) => n.problems.length || n.warnings.length);
  const change = (data) => attempt(async () => { await api("PATCH", `/fictions/${ctx.fiction.id}/proposals/${p.id}`, data); ctx.reload(); });
  const name = plain(ctx, batch, p).slice(0, 80);
  return h("li", { class: `record proposal ${p.state}` }, h("div", {},
    sentence(ctx, batch, p), " ",
    d.basis && d.basis !== "narrative" && h("span", { class: "mark guess" }, d.basis),
    d.quote && h("q", {}, d.quote.replace(/^[“"]|[”"]$/g, "")),
    (d.links ?? []).map((l) => h("p", { class: "fate" }, `${EFFECT[l.mode]}: ${targetText(ctx, batch, l)}`)),
    (p.warnings ?? []).map((w) => h("p", { class: "warning" }, w)),
    (p.problems ?? []).map((w) => h("p", { class: "problem" }, w)),
    actions && p.state === "pending" && [
      ["subject", "object"].filter((f) => d[f]?.name).map((f) => settle(ctx, batch, p, f, change)),
      (p.duplicates ?? []).filter((x) => x.usable).map((x) => h("p", {}, h("button", { "data-focus": `use-${p.id}`, onclick: () => change({ existing: x.id }) }, `This is ${ctx.world.own_names[x.id]}`))),
      undecided.length > 0 && h("p", { class: "warning" }, `Decide on ${undecided.map((n) => plain(ctx, batch, n).slice(0, 50)).join("; ")} first.`),
      needs.length > 0 && !undecided.length && !p.problems.length && h("p", { class: "muted" }, `Accepting this also accepts ${needs.map((n) => plain(ctx, batch, n).slice(0, 50)).join("; ")}.`),
    ]),
  h("span", { class: "ch", title: `From chapter ${batch.chapter}` }, `ch ${d.known_from}`),
  actions && h("div", { class: "row decisions" }, p.state === "pending" ? [
    h("button", { "data-focus": `accept-${p.id}`, "aria-label": `Accept: ${name}`, disabled: p.problems.length > 0 || undecided.length > 0, onclick: () => decide(ctx, "accept", [...needs.map((n) => n.id), p.id]) }, p.duplicates?.length ? "Accept as new" : "Accept"),
    h("button", { class: "quiet", "aria-label": `Edit: ${name}`, onclick: () => editForm(ctx, batch, p) }, "Edit"),
    h("button", { class: "quiet", "data-focus": `reject-${p.id}`, "aria-label": `Reject: ${name}`, onclick: () => decide(ctx, "reject", [p.id]) }, "Reject"),
  ] : [h("span", { class: `mark ${p.state === "accepted" ? "ok" : ""}` }, DECIDED[p.state]),
    p.state !== "accepted" && h("button", { class: "quiet", "aria-label": `Reconsider: ${name}`, onclick: () => decide(ctx, "reopen", [p.id]) }, "Reconsider")]));
}

// Entries a reference can point to: new ones from this batch, and those met by its chapter.
function choices(ctx, batch) {
  const { entries, own_names: own } = ctx.world;
  const fresh = batch.proposals.filter((p) => p.kind === "entity" && ["pending", "accepted"].includes(p.state)).map((p) => [`key:${p.key}`, p.data.name]);
  const met = entries.filter((e) => e.introduced_in <= batch.chapter).flatMap((e) => [[`id:${e.id}`, e.name],
    ...e.merged_ids.map((i) => [`id:${i}`, `${own[i]} (part of ${e.name})`])]);
  return [fresh.length && { group: "From this batch", options: fresh }, met.length && { group: "In the codex", options: met }].filter(Boolean);
}
const toRef = (value) => { const [type, ...rest] = value.split(":"); return type === "id" ? { id: Number(rest[0]) } : { key: rest.join(":") }; };
const fromRef = (ref) => (ref?.id ? `id:${ref.id}` : ref?.key ? `key:${ref.key}` : "");

function settle(ctx, batch, p, field, change) {
  const options = choices(ctx, batch);
  if (!options.length) return null;
  const select = h("select", { "aria-label": `Entry meant by ${p.data[field].name}` }, h("option", { value: "" }, `Who or what is “${p.data[field].name}”?`),
    options.map((g) => h("optgroup", { label: g.group }, g.options.map(([v, l]) => h("option", { value: v }, l)))));
  select.addEventListener("change", () => { if (select.value) change({ [field]: toRef(select.value) }); });
  return h("p", {}, select);
}

async function editForm(ctx, batch, p) {
  // Offer the records of whoever this is about. After changing that, save and edit again.
  let about = [];
  if (p.data.subject?.id) {
    try { about = (await ctx.entry(p.data.subject.id))?.history ?? []; } catch (problem) { toast(problem.message); return; }
  }
  const d = p.data, entries = choices(ctx, batch), pick = [{ group: "Choose", options: [["", "Choose an entry"]] }, ...entries];
  const records = about.filter((a) => a.state === "current" && a.known_from <= batch.chapter && a.kind !== "name");
  const siblings = batch.proposals.filter((o) => o.id !== p.id && !["entity", "name"].includes(o.kind) && ["pending", "accepted"].includes(o.state));
  const links = d.links ?? [];
  const canLink = !["entity", "name"].includes(p.kind);
  const targets = [["", "None"], ...siblings.map((o) => [`key:${o.key}`, `This batch: ${plain(ctx, batch, o).slice(0, 80)}`]),
    ...records.map((a) => [`record:${a.id}`, `${describe(ctx.world, a)}`.slice(0, 100)])];
  const met = entries.find((g) => g.group === "In the codex")?.options.map(([v, l]) => [v.slice(3), l]) ?? [];
  openForm({
    title: "Edit proposal", submit: "Save changes",
    fields: [
      p.kind === "entity" && { name: "existing", label: "Entry", type: "select", value: d.existing ?? "", options: [["", "Create a new entry"], ...met.map(([v, l]) => [v, `Already in the codex: ${l}`])] },
      p.kind === "entity" && { name: "name", label: "Name", required: true, value: d.name, hint: "For an existing entry, a different name is added as an alias." },
      p.kind === "entity" && { name: "kind", label: "Kind", type: "select", value: d.kind, options: Object.entries(KINDS).map(([k, v]) => [k, v[0]]), when: (v) => !v.existing },
      p.kind === "entity" && { name: "description", label: "Description", type: "textarea", value: d.description },
      p.kind !== "entity" && { name: "subject", label: p.kind === "relationship" ? "From" : "About", type: "select", required: true, options: pick, value: fromRef(d.subject) },
      p.kind === "name" && { name: "predicate", label: "Use as", type: "select", value: d.predicate, options: [["alias", "Alias"], ["primary", "Main name from this chapter on"]] },
      ["fact", "relationship"].includes(p.kind) && { name: "predicate", label: "Label", required: true, value: d.predicate },
      ["relationship", "identity"].includes(p.kind) && { name: "object", label: p.kind === "identity" ? "Is really" : "To", type: "select", required: true, options: pick, value: fromRef(d.object) },
      !["entity", "identity"].includes(p.kind) && { name: "value", label: p.kind === "name" ? "Name" : p.kind === "fact" ? "Text" : "Detail (optional)", type: p.kind === "fact" ? "textarea" : "text", required: p.kind !== "relationship", value: d.value },
      d.basis && { name: "basis", label: "Basis", type: "select", options: BASIS, value: d.basis },
      { name: "known_from", label: "Known from chapter", type: "number", min: 0, required: true, value: d.known_from },
      { name: "quote", label: "Quote or source (optional)", value: d.quote },
      ...links.map((l, i) => ({ name: `link${i}`, label: `Effect on “${targetText(ctx, batch, l).slice(0, 60)}”`, type: "select", value: l.mode, options: [...LINK_OPTIONS, ["", "No effect: remove this link"]] })),
      canLink && { name: "target", label: links.length ? "Also affects" : "Affects an existing record", type: "select", options: targets, value: "" },
      canLink && { name: "mode", label: "How", type: "select", options: LINK_OPTIONS, value: "changed", when: (v) => v.target },
    ].filter(Boolean),
    onsubmit: async (values) => {
      const { target, mode, ...data } = values;
      for (const f of ["subject", "object"]) if (f in data) data[f] = data[f] ? toRef(data[f]) : null;
      if (p.kind === "entity") data.existing = data.existing ? Number(data.existing) : null;
      if (canLink) {
        data.links = links.flatMap(({ mode: _, ...l }, i) => (data[`link${i}`] ? [{ ...l, mode: data[`link${i}`] }] : []));
        links.forEach((_, i) => delete data[`link${i}`]);
        if (target) { const [type, ...rest] = target.split(":"); data.links.push({ [type]: type === "record" ? Number(rest[0]) : rest.join(":"), mode }); }
      }
      await api("PATCH", `/fictions/${ctx.fiction.id}/proposals/${p.id}`, data);
      ctx.reload();
    },
  });
}
