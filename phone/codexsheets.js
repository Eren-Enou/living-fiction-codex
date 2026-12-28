// Panels for writing knowledge down, meant to take a few seconds while reading.

import { codex, forget, record, reword } from "./codex.js";
import { BASES, ENTRY_KINDS, MODES, canSupersede, findEntry, sentence } from "./knowledge.js";
import { UNITS, fold, place, readNumber } from "./model.js";
import { attempt, chips, drafts, field, form, h, sheet, toast } from "./ui.js";

const TYPES = { fact: "Fact", relationship: "Connection", name: "Other name", identity: "Same person" };
const KIND_NAMES = Object.fromEntries(Object.entries(ENTRY_KINDS).map(([k, [one]]) => [k, one]));
let lists = 0;

// A name with suggestions from what is known at the chosen point. A new name asks what it is.
function who(label, names, wide) {
  const listId = `names-${++lists}`, kind = { value: null }, input = h("input", { autocomplete: "off", autocapitalize: "words", list: listId });
  const list = h("datalist", { id: listId }), kinds = h("div", { class: "field", hidden: true });
  const draw = () => {
    const known = names(), typed = fold(input.value.trim());
    list.replaceChildren(...known.map((n) => h("option", { value: n })));
    kinds.hidden = !typed || known.some((n) => fold(n) === typed);
  };
  kinds.append(h("span", { class: "label" }, "New. What is it?"), chips("What is it?", KIND_NAMES, null, (k) => { kind.value = k; }));
  input.addEventListener("input", draw);
  draw();
  return { input, draw, element: h("div", { class: "stack" }, field(label, input), list, kinds), read: () => ({ name: input.value, kind: kind.value }) };
}

export function recordSheet(titleId, known, entry, replaces) {
  const key = `codex:${titleId}`, draft = (!entry && !replaces && drafts.get(key)) || {}, unit = known.unit;
  const now = { type: replaces && replaces.kind !== "name" ? replaces.kind : draft.type ?? "fact", basis: replaces?.basis ?? draft.basis ?? "narrative", mode: "changed" };
  const where = h("input", { inputmode: "decimal", autocomplete: "off", value: known.at }), main = h("input", { type: "checkbox" });
  const point = () => { const n = readNumber(where.value); return n === undefined || n === null || n > known.progress ? null : n; };
  // Suggestions come from the point being written about, so they cannot name what is learned later.
  const names = () => { const n = point(), view = n === null ? null : codex(titleId, n)?.view; return view ? view.entries.flatMap((e) => [e.name, ...e.aliases]) : []; };
  const subject = who("Who or what?", names), object = who("Connected to", names);
  const label = h("input", { autocomplete: "off", autocapitalize: "none" }), text = h("textarea", { rows: 3, value: draft.value ?? "" });
  if (draft.subject) { subject.input.value = draft.subject; subject.draw(); }
  if (replaces) label.value = replaces.predicate;
  const keep = () => { if (!entry && !replaces) drafts.set(key, text.value.trim() || subject.input.value.trim() ? { type: now.type, basis: now.basis, value: text.value, subject: subject.input.value } : null); };
  const labelField = field("Label", label), textField = field("What did you learn?", text), mainRow = h("label", { class: "switch" }, h("span", {}, "Use as the main name from here"), main);
  const basisRow = h("div", { class: "field" }, h("span", { class: "label" }, "How sure is it?"), chips("How sure is it?", BASES, now.basis, (b) => { now.basis = b; keep(); }));
  const more = () => {
    const t = now.type;
    object.element.hidden = t !== "relationship" && t !== "identity";
    object.element.querySelector("label").textContent = t === "identity" ? "Is really" : "Connected to";
    labelField.hidden = t === "name" || t === "identity";
    labelField.firstChild.textContent = t === "relationship" ? "How, such as “ally of”" : entry?.kind === "mystery" ? "Label, or “resolution” for the answer" : "Label, such as “home” (optional)";
    textField.firstChild.textContent = t === "name" ? "Other name" : t === "fact" ? "What did you learn?" : "More (optional)";
    mainRow.hidden = t !== "name";
    basisRow.hidden = t === "name";
  };
  where.addEventListener("input", () => { subject.draw(); object.draw(); });
  more();
  const target = replaces && known.view.records.get(replaces.id), modes = target && (canSupersede("narrative", target.basis) ? MODES : { conflicts: MODES.conflicts });
  const panel = sheet(replaces ? "What changed?" : entry ? entry.name : "Record something", (close) => form("Save", async () => {
    if (point() === null) throw new Error(`Choose a ${unit} you have already read, up to ${known.progress.toLocaleString()}.`);
    const undo = await record(titleId, { type: now.type, basis: now.type === "name" ? "narrative" : now.basis, at: point(), subject: entry ? { id: entry.id } : subject.read(),
      ...(["relationship", "identity"].includes(now.type) && { object: replaces?.object ? { id: replaces.object } : object.read() }), label: labelField.hidden ? "" : label.value, value: text.value, main: main.checked,
      ...(replaces && { replaces: { target_id: replaces.id, mode: now.mode } }) });
    drafts.set(key, null);
    close();
    toast("Recorded.", "Undo", undo);
  },
  replaces && h("p", { class: "quote" }, sentence(known.view, replaces)),
  replaces && chips("What happened?", modes, now.mode, (m) => { now.mode = m; }),
  !entry && subject.element,
  !replaces && chips("Kind of record", TYPES, now.type, (t) => { now.type = t; more(); keep(); }),
  !(replaces?.object) && object.element, labelField, textField, mainRow, basisRow, field(`Learned at ${unit}`, where)), () => text.value.trim() !== "");
  panel.addEventListener("input", keep);
}

// One record: when it was learned, what it replaces, and what can be done with it.
export function knowledgeSheet(titleId, known, a) {
  const { view, unit } = known, entry = findEntry(view, a.subject), learned = (n) => place({ [unit]: n }, unit);
  const others = (title, ids) => ids.length > 0 && h("div", {}, h("h3", {}, title), ids.map((i) => view.records.get(i)).map((r) => h("p", { class: "quote" }, sentence(view, r), h("small", {}, ` ${learned(r.known_from)}`))));
  const kind = a.basis !== "narrative" ? BASES[a.basis] : a.status === "verified" ? "The story says so" : "Unverified";
  sheet(entry.name, (close) => h("div", { class: "stack" },
    h("p", { class: "words" }, sentence(view, a)), h("p", { class: "hint" }, `${kind}. Learned at ${learned(a.known_from)}.${a.source_note ? ` Source: ${a.source_note}` : ""}`),
    others("Replaced by", a.superseded_by), others("Replaces", a.supersedes), others("Conflicts with", a.conflicts_with),
    h("div", { class: "links" }, [a.subject, a.object].filter((x, i, all) => x !== null && all.indexOf(x) === i).map((x) => h("a", { href: `#/codex/${encodeURIComponent(titleId)}/${encodeURIComponent(x)}`, onclick: close }, `Open ${findEntry(view, x).name}`))),
    a.state === "current" && ["fact", "relationship"].includes(a.kind) && h("button", { class: "wide", onclick: () => { close(); recordSheet(titleId, known, { ...entry, id: a.subject_id }, a); } }, "This changed"),
    a.own && a.kind !== "identity" && h("button", { class: "wide", onclick: () => { close(); editSheet(titleId, a); } }, "Edit"),
    a.own ? h("button", { class: "danger", onclick: () => knowledgeSheet.remove(titleId, a.id, close) }, "Delete") : h("p", { class: "hint" }, "From the desktop app. You can add to it here, and correct it there.")));
}
knowledgeSheet.remove = (titleId, id, after) => attempt(async () => { const undo = await forget(titleId, id); after(); toast("Deleted.", "Undo", undo); });

function editSheet(titleId, a) {
  const label = h("input", { autocomplete: "off", value: a.predicate }), text = h("textarea", { rows: 3, value: a.value });
  sheet("Edit", (close) => form("Save", async () => { const undo = await reword(titleId, a.id, { label: label.value, value: text.value }); close(); toast("Saved.", "Undo", undo); },
    a.kind !== "name" && field("Label", label), field(a.kind === "name" ? "Name" : "Text", text)), () => true);
}
