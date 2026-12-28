// A story as a file for the desktop app, with what was recorded on the phone. Pure.
//
// Like the desktop's own export it holds everything, also what the reader has not reached, because without it the
// receiver could not go on. It is only ever written to a file. The desktop adds it as a new story.

import { checkWorld } from "./worldfile.js";
import { STATUS } from "./model.js";

const list = (world, name) => world?.tables[name] ?? [];

// `records` is what `gather` returns, `journal` the reader's entries for this title.
export function worldFor(title, world, added, records, journal, source) {
  if (added.some((r) => r.unit !== "chapter") || title.unit !== "chapter") throw new Error("The desktop app counts chapters, and this title does not.");
  const up = Math.ceil;  // It has no chapter 10.5. A later chapter can never show something too early.
  const tables = { ...world?.tables }, entity = new Map(), assertion = new Map(), next = (rows) => { let n = Math.max(0, ...rows.map((r) => r.id)); return () => ++n; };
  const newEntity = next(list(world, "entities")), newAssertion = next(list(world, "assertions")), newNote = next(list(world, "notes")), to = (map) => (id) => map.get(id) ?? id;
  for (const r of added) if (r.type === "entity") entity.set(r.id, newEntity());
  for (const r of added) if (r.type === "assertion") assertion.set(r.id, newAssertion());
  const e = to(entity), a = to(assertion), same = new Map(records.entities.map((x) => [x.id, x.same_as]));
  tables.entities = [...list(world, "entities").map((x) => ({ ...x, same_as: same.get(x.id) === null ? null : e(same.get(x.id)) })),
    ...added.filter((r) => r.type === "entity").map((r) => ({ id: e(r.id), kind: r.kind, introduced_in: up(r.introduced_in), same_as: same.get(r.id) === null ? null : e(same.get(r.id)) }))];
  const mine = added.filter((r) => r.type === "assertion");
  tables.assertions = [...list(world, "assertions"), ...mine.map((r) => ({ id: a(r.id), kind: r.kind, subject_id: e(r.subject_id), predicate: r.predicate, value: r.value, object_id: r.object_id === null ? null : e(r.object_id), known_from: up(r.known_from), basis: r.basis,
    status: r.basis === "narrative" && (r.origin !== "ai" || r.checked) ? "verified" : "unverified", origin: r.origin ?? "reader", source_note: r.source_note ?? "", created_at: r.createdAt }))];
  tables.assertion_links = [...list(world, "assertion_links"), ...mine.flatMap((r) => r.links.map((l) => ({ source_id: a(r.id), target_id: a(l.target_id), mode: l.mode })))];
  // The desktop's notes as they read now, and what was written on the phone. The desktop knows only one kind.
  const copies = new Map(journal.map((x) => [x.id, x]));
  tables.notes = [...list(world, "notes").flatMap((n) => { const c = copies.get(`${source}-n${n.id}`); return c && c.body ? [{ ...n, body: c.body, chapter: up(c.position?.chapter ?? n.chapter) }] : []; }),
    ...journal.filter((x) => !x.id.startsWith("desktop-") && x.body.trim() && typeof x.position?.chapter === "number").map((x) => ({ id: newNote(), entity_id: null, chapter: up(x.position.chapter), body: x.body, created_at: x.createdAt }))];
  const progress = Math.floor(title.position.chapter ?? 0), chapters = new Map(list(world, "chapters").map((c) => [c.number, c]));
  for (const n of [progress, ...tables.entities.map((x) => x.introduced_in), ...tables.assertions.map((x) => x.known_from), ...tables.notes.map((x) => x.chapter)]) if (!chapters.has(n)) chapters.set(n, { number: n, title: "", body: "", source_url: "", processed_at: null });
  tables.chapters = [...chapters.values()].sort((x, y) => x.number - y.number);
  return checkWorld({ format: "codex-world", version: 1, spoilers: "SPOILERS: this file contains everything recorded for this story, including chapters its owner has not finished.",
    fiction: { title: title.title, author: title.author, cover_url: world?.fiction.cover_url ?? "", source_url: title.link || (world?.fiction.source_url ?? ""), status: Object.hasOwn(STATUS, title.status) ? title.status : "reading", current_chapter: progress }, tables });
}

// Does a desktop file already hold what was recorded on this phone? Then adding it would double everything.
export const holds = (world, added) => { const seen = new Set(list(world, "assertions").map((a) => `${a.created_at} ${a.kind} ${a.value}`)); return added.some((r) => r.type === "assertion" && seen.has(`${r.createdAt} ${r.kind} ${r.value}`)); };
