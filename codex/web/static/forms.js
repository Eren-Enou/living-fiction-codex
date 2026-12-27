// Dialogs for creating and editing library items and knowledge.

import { api, openForm, toast } from "./dom.js";

export const KINDS = {
  character: ["Character", "Characters"], faction: ["Faction", "Factions"],
  location: ["Location", "Locations"], species: ["Species or culture", "Species and cultures"],
  power: ["Ability or power", "Abilities and powers"], item: ["Item", "Items"],
  event: ["Event", "Events"], term: ["Term", "Terminology"], mystery: ["Mystery", "Mysteries"],
};
const STATUS = [["reading", "Reading"], ["paused", "Paused"], ["completed", "Completed"], ["dropped", "Dropped"], ["planned", "Planned"]];
const BASIS = [["narrative", "The story states it"], ["interpretation", "Interpretation: inferred from the text"], ["theory", "Theory: a guess"]];
const VERIFIED = [["verified", "Verified against the text"], ["unverified", "Not verified"]];
const FACT_LABELS = ["description", "occupation", "status", "goal", "origin", "ability", "cost", "secret", "resolution"];
const TIE_LABELS = ["ally of", "enemy of", "member of", "leader of", "sibling of", "parent of", "mentor of", "located in", "carries", "took part in"];

export function fictionForm(fiction, done, removed) {
  openForm({
    title: fiction ? "Edit fiction" : "Add a fiction",
    submit: fiction ? "Save" : "Add fiction",
    fields: [
      { name: "title", label: "Title", value: fiction?.title, required: true },
      { name: "author", label: "Author", value: fiction?.author },
      { name: "status", label: "Status", type: "select", options: STATUS, value: fiction?.status ?? "reading" },
      ...(fiction ? [] : [{ name: "current_chapter", label: "Last chapter you finished", type: "number", min: 0, value: 0, required: true }]),
      { name: "source_url", label: "Story link", type: "url", value: fiction?.source_url },
      { name: "cover_url", label: "Cover image link", type: "url", value: fiction?.cover_url, hint: "Loaded from that site each time it is shown." },
    ],
    onsubmit: async (data) => {
      const result = fiction ? await api("PATCH", `/fictions/${fiction.id}`, data) : await api("POST", "/fictions", data);
      done(fiction?.id ?? result.id);
    },
    extra: fiction && ((close) => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "danger";
      button.textContent = "Remove from library";
      button.onclick = async () => {
        try {
          await api("DELETE", `/fictions/${fiction.id}`);
        } catch (problem) { toast(problem.message); return; }
        close();
        removed();
        toast(`Removed ${fiction.title}.`, "Undo", async () => {
          await api("POST", `/fictions/${fiction.id}/restore`);
          removed();
        }, true);
      };
      return button;
    }),
  });
}

export function progressForm(fiction, done) {
  openForm({
    title: "Set reading progress", submit: "Set progress",
    intro: "Views never go past this chapter.",
    fields: [{ name: "chapter", label: "Last chapter you finished", type: "number", min: 0, value: fiction.current_chapter, required: true }],
    onsubmit: async ({ chapter }) => { await api("POST", `/fictions/${fiction.id}/progress`, { chapter }); done(); },
  });
}

// ctx: {fiction, world, reload(), open(entryId)}

function saved(ctx, chapter) {
  toast(chapter > ctx.world.chapter ? `Saved. It appears from chapter ${chapter}.` : "Saved.");
  ctx.reload();
}

export function entryForm(ctx, entry) {
  const base = `/fictions/${ctx.fiction.id}/entries`;
  openForm({
    title: entry ? "Edit entry" : "New entry", submit: entry ? "Save" : "Create entry",
    intro: entry && "To change the name, edit it in the knowledge history or add a new main name.",
    fields: [
      ...(entry ? [] : [{ name: "name", label: "Name the reader first hears", required: true }]),
      { name: "kind", label: "Kind", type: "select", options: Object.entries(KINDS).map(([k, v]) => [k, v[0]]), value: entry?.kind ?? "character" },
      { name: "introduced_in", label: "Introduced in chapter", type: "number", min: 0, required: true, value: entry?.introduced_in ?? ctx.world.chapter },
      ...(entry ? [] : [
        { name: "summary", label: "What is known at that point", type: "textarea" },
        { name: "status", label: "Verification", type: "select", options: VERIFIED, value: "verified" },
      ]),
    ],
    onsubmit: async (data) => {
      if (entry) await api("PATCH", `${base}/${entry.id}`, data);
      else {
        const { id } = await api("POST", base, data);
        if (data.introduced_in <= ctx.world.chapter) ctx.open(id);
      }
      saved(ctx, data.introduced_in);
    },
  });
}

const TITLES = { fact: "fact", relationship: "relationship", name: "name", identity: "identity reveal", theory: "theory" };

// type is an assertion kind, or "theory" for a fact preset as one.
export function assertionForm(ctx, entry, type, existing, replacing) {
  const { world, fiction } = ctx;
  const kind = type === "theory" ? "fact" : type;
  const theory = type === "theory" || existing?.basis === "theory";
  const base = `/fictions/${fiction.id}/assertions`;
  const others = Object.entries(KINDS).map(([k, [, plural]]) => ({
    group: plural, options: world.entries.filter((e) => e.kind === k && e.id !== entry.id).map((e) => [e.id, e.name]),
  })).filter((g) => g.options.length);
  if (!others.length && (kind === "relationship" || kind === "identity")) {
    toast("Add another entry first, so there is something to link to.");
    return;
  }
  const replaceable = entry.history.filter((a) => a.state === "current" && a.id !== existing?.id && a.kind !== "name");
  const guessed = (v) => (v.basis ?? "narrative") !== "narrative";

  openForm({
    title: `${existing ? "Edit" : replacing ? "Replace with a new" : "Add"} ${TITLES[type]}`,
    submit: existing ? "Save" : "Add",
    intro: kind === "identity" ? `From the chapter you choose, ${entry.name} becomes part of the other entry. Before it, they stay separate.` : null,
    fields: [
      kind === "name" && { name: "predicate", label: "Use as", type: "select", options: [["alias", "Alias"], ["primary", "Main name from this chapter on"]], value: existing?.predicate ?? "alias" },
      kind === "fact" && { name: "predicate", label: "Label", required: true, suggestions: FACT_LABELS, value: existing?.predicate ?? replacing?.predicate ?? (theory ? "theory" : ""), hint: entry.kind === "mystery" && !theory ? "Use “resolution” to mark this mystery solved." : null },
      kind === "relationship" && { name: "predicate", label: `${entry.name} is…`, required: true, suggestions: TIE_LABELS, value: existing?.predicate },
      (kind === "relationship" || kind === "identity") && {
        name: "object_id", label: kind === "identity" ? "Is really" : "To", type: "select", options: others, required: true,
        value: existing?.object ?? replacing?.object ?? others[0].options[0][0],
      },
      kind !== "identity" && { name: "value", label: kind === "name" ? "Name" : kind === "fact" ? "Text" : "Detail (optional)", type: kind === "fact" ? "textarea" : "text", required: kind !== "relationship", value: existing?.value },
      { name: "known_from", label: "Known from chapter", type: "number", min: 0, required: true, value: existing?.known_from ?? (theory ? fiction.current_chapter : world.chapter), hint: "When you learned it, not when it happened." },
      kind !== "name" && { name: "basis", label: "Basis", type: "select", options: BASIS, value: existing?.basis ?? (theory ? "theory" : "narrative") },
      { name: "status", label: "Verification", type: "select", options: VERIFIED, value: existing?.status ?? "verified", when: (v) => !guessed(v) },
      { name: "source_note", label: "Quote or source (optional)", value: existing?.source_note },
      replaceable.length && { name: "target", label: "Affects an existing record", type: "select", options: [["", "None"], ...replaceable.map((a) => [a.id, describe(world, a)])], value: replacing?.id ?? "" },
      replaceable.length && { name: "mode", label: "How", type: "select", value: "changed", when: (v) => v.target,
        options: [["changed", "Replaces it: it was true until now"], ["corrected", "Replaces it: it was never true"], ["conflicts", "Conflicts with it: both stand"]] },
    ].filter(Boolean),
    onsubmit: async ({ target, mode, object_id, ...data }) => {
      if (object_id) {
        // After a merge the form shows the combined entry; keep the original link unless it was changed.
        data.object_id = existing && Number(object_id) === existing.object ? existing.object_id : Number(object_id);
      }
      if (guessed(data)) data.status = "unverified";
      if (target) data.links = [{ target_id: Number(target), mode }];
      if (existing) await api("PATCH", `${base}/${existing.id}`, data);
      else await api("POST", base, { ...data, kind, subject_id: entry.id });
      saved(ctx, data.known_from);
    },
  });
}

export function noteForm(ctx, entry, note) {
  const base = `/fictions/${ctx.fiction.id}/notes`;
  openForm({
    title: note ? "Edit note" : entry ? `Note about ${entry.name}` : "Add a note", submit: note ? "Save" : "Add note",
    fields: [
      { name: "body", label: "Note", type: "textarea", rows: 5, required: true, value: note?.body },
      { name: "chapter", label: "Written after chapter", type: "number", min: 0, required: true, value: note?.chapter ?? ctx.fiction.current_chapter, hint: "Hidden when you view earlier chapters." },
    ],
    onsubmit: async (data) => {
      if (note) await api("PATCH", `${base}/${note.id}`, data);
      else await api("POST", base, { ...data, entity_id: entry?.id ?? null });
      saved(ctx, data.chapter);
    },
  });
}

export function chapterForm(ctx, chapter) {
  openForm({
    title: chapter ? `Chapter ${chapter.number}` : "Add a chapter",
    fields: [
      ...(chapter ? [] : [{ name: "number", label: "Number", type: "number", min: 0, required: true, value: ctx.world.chapter }]),
      { name: "title", label: "Title", value: chapter?.title },
      { name: "body", label: "Text (optional)", type: "textarea", rows: 10, value: chapter?.body, hint: "Stored only on this computer." },
    ],
    onsubmit: async ({ number = chapter?.number, ...data }) => {
      await api("PUT", `/fictions/${ctx.fiction.id}/chapters/${number}`, data);
      saved(ctx, number);
    },
  });
}

export async function remove(ctx, type, id, label) {
  const path = `/fictions/${ctx.fiction.id}/${type}/${id}`;
  try {
    await api("DELETE", path);
  } catch (problem) { toast(problem.message); return; }
  ctx.reload();
  toast(`Deleted ${label}.`, "Undo", async () => {
    try { await api("POST", `${path}/restore`); } catch (problem) { toast(problem.message); }
    ctx.reload();
  });
}

// One line of plain text for a record.
export function describe(world, a) {
  const name = (id) => world.entries.find((e) => e.id === id)?.name ?? "Unknown";
  if (a.kind === "name") return `${a.predicate === "primary" ? "Known as" : "Also called"} ${a.value}`;
  if (a.kind === "identity") return `${world.own_names[a.subject_id]} is really ${world.own_names[a.object_id]}`;
  if (a.kind === "relationship") return `${name(a.subject)} ${a.predicate} ${name(a.object)}`;
  return `${a.predicate}: ${a.value}`;
}
