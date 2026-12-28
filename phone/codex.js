// The only module that reads story records, discussions and suggestions on the phone. What is in storage includes chapters the reader has not
// reached, so it never leaves this file: everyone else gets a view from `look`, limited to a point already read.

import { checkWorld } from "./worldfile.js";
import { compose, findEntry, gather, joining, look, redate, withdraw } from "./knowledge.js";
import { Refused, clean, noHandles } from "./extraction.js";
import { accept, check, indexOf, readAnswer, takeBack, withNeeds } from "./review.js";
import { waiting } from "./talk.js";
import { worldFor } from "./transfer.js";
import { newId, place } from "./model.js";
import { load, loadOne } from "./db.js";
import { commit, onChange, state } from "./store.js";
import { worldId } from "./backup.js";

const byAge = (a, b) => a.createdAt.localeCompare(b.createdAt) || (a.id < b.id ? -1 : 1);
let held = null, turn = 0;
onChange((changed) => { if (changed.some((s) => ["worlds", "knowledge", "journal", "discussions", "batches"].includes(s))) held = null; });

async function open(titleId) {
  if (held?.titleId === titleId) return held;
  const mine = ++turn, world = await loadOne("worlds", worldId(titleId)), stored = await load(["knowledge", "discussions", "batches"]), of = (s) => stored[s].filter((r) => r.titleId === titleId), added = of("knowledge");
  const source = world?.source ?? titleId, found = { titleId, added, world, source, discussions: of("discussions").sort(byAge), batches: of("batches").sort(byAge), views: new Map(), unit: world ? "chapter" : added[0]?.unit ?? of("discussions")[0]?.unit ?? of("batches")[0]?.unit ?? null };
  try {
    found.records = gather(world && checkWorld(world.document), added, (n) => {
      const e = state.journal.get(`${source}-n${n}`);
      return e?.titleId === titleId ? { body: e.body, chapter: e.position?.chapter ?? 0 } : null;
    });
  } catch { found.broken = true; }  // The reason could describe a chapter not reached yet.
  if (mine === turn) held = found;  // A slower, older read must not replace a newer one.
  return found;
}

// Answers and suggestions that wait for the reader in any story, newest first. Those from further on than the reader is
// are left out, as everywhere. Says nothing about what a suggestion holds.
const FORGOTTEN = 14 * 86_400_000;
let waitingNow = null;
onChange((changed) => { if (changed.some((s) => ["titles", "discussions", "batches"].includes(s))) waitingNow = null; });
export function unfinished() {
  return waitingNow ??= load(["discussions", "batches"]).then(({ discussions, batches }) => {
    const here = (r) => { const t = state.titles.get(r.titleId); return t && r.at <= (t.position[r.unit] ?? 0); }, recent = (r) => Date.now() - new Date(r.updatedAt) < FORGOTTEN;
    return [...batches.filter(here).map((b) => ({ b, left: b.items.filter((p) => p.state === "pending").length })).filter(({ b, left }) => left || (!b.items.length && recent(b))).map(({ b, left }) => ({ titleId: b.titleId, batch: b.id, left, at: b.updatedAt })),
      ...discussions.filter((d) => here(d) && waiting(d) && recent(d)).map((d) => ({ titleId: d.titleId, discussion: d.id, question: d.question, at: d.updatedAt }))].sort((a, b) => b.at.localeCompare(a.at));
  }).catch((problem) => { waitingNow = null; throw problem; });
}

export const prepare = async (titleId) => { await open(titleId); };

// Null until `prepare` has finished. `at` defaults to the reader's progress, and cannot pass it.
export function codex(titleId, at = null) {
  const title = state.titles.get(titleId);
  if (held?.titleId !== titleId || !title) return null;
  if (held.broken) return { broken: true };
  const unit = held.unit ?? title.unit, progress = title.position[unit] ?? 0, point = at === null ? progress : Math.min(at, progress);
  if (!held.views.has(point)) {
    if (held.views.size > 20) held.views.clear();
    held.views.set(point, look(held.records, progress, point));
  }
  // Talk and suggestions belong to a point too. What was said further on is not there, and not counted.
  const by = (list) => list.filter((r) => r.unit === unit && r.at <= point).map((r) => structuredClone(r));
  return { unit, progress, at: point, now: point === progress, view: held.views.get(point), discussions: by(held.discussions), batches: by(held.batches) };
}

async function writable(titleId) {
  const found = await open(titleId), title = state.titles.get(titleId);
  if (found.broken) throw new Error("The story records cannot be read, so nothing can be added.");
  const unit = found.unit ?? title.unit;
  return { ...found, title, unit, progress: title.position[unit] ?? 0 };
}

export async function record(titleId, input) {
  const { records, unit: by, progress } = await writable(titleId), made = compose(input, { records, progress, titleId, unit: by, newId, now: new Date(), where: (n) => place({ [by]: n }, by) });
  await commit({ knowledge: made });
  return () => commit({}, { knowledge: made.map((r) => r.id) });
}

const added = async (titleId, id) => {
  const all = (await open(titleId)).added, found = all.find((r) => r.id === id);
  if (!found) throw new Error("Only what you recorded on this phone can be changed here.");
  return [all, found];
};

export async function reword(titleId, id, { label, value, at }) {
  const [all, before] = await added(titleId, id), { records, progress } = await writable(titleId), next = { ...before, predicate: before.kind === "name" ? before.predicate : label.trim(), value: value.trim(), updatedAt: new Date().toISOString() };
  if (["name", "fact"].includes(next.kind) && !next.value) throw new Error("Write something, or delete it instead.");
  if (["fact", "relationship"].includes(next.kind) && !next.predicate) throw new Error("It needs a label.");
  // Moving it can move others, such as everything learned when an entry was first met.
  const moved = at === before.known_from ? [] : redate(all.map((r) => (r.id === id ? next : r)), look(records, progress), id, at, progress, new Date()), puts = [next, ...moved].filter((r, i, list) => list.findLastIndex((o) => o.id === r.id) === i);
  await commit({ knowledge: puts });
  return () => commit({ knowledge: all.filter((r) => puts.some((p) => p.id === r.id)) });
}

// The reader has compared a suggestion with the story.
export async function confirm(titleId, id) {
  const [, before] = await added(titleId, id);
  if (before.basis !== "narrative") throw new Error("Only what the story says can be checked. This is a guess.");
  await commit({ knowledge: [{ ...before, checked: true, updatedAt: new Date().toISOString() }] });
  return () => commit({ knowledge: [before] });
}

// Two entries written down twice. No record is changed, so `forget` with the merge's id separates them exactly.
export async function join(titleId, goneId, keptId) {
  const { records, unit, progress } = await writable(titleId), made = joining(look(records, progress), goneId, keptId, { titleId, unit, newId, now: new Date() });
  await commit({ knowledge: [made] });
  return () => commit({}, { knowledge: [made.id] });
}

export async function forget(titleId, id) {
  const [all] = await added(titleId, id), { removed, changed } = withdraw(all, id), gone = new Set(removed.map((r) => r.id)), stamp = new Date().toISOString();
  await commit({ knowledge: changed.map((r) => ({ ...r, links: r.links.filter((l) => !gone.has(l.target_id)), updatedAt: stamp })) }, { knowledge: [...gone] });
  return () => commit({ knowledge: [...removed, ...changed] });
}

// Discussions and suggestions

async function save(store, record, before) {
  await commit({ [store]: [record] });
  return () => (before ? commit({ [store]: [before] }) : commit({}, { [store]: [record.id] }));
}
const one = async (titleId, store, id) => { const found = (await open(titleId))[store].find((r) => r.id === id); if (!found) throw new Error("This is no longer here."); return found; };

// Returns { id, undo }. `fields` with an id changes that discussion.
export async function discuss(titleId, { id, ...fields }) {
  const { unit, progress } = await writable(titleId), stamp = new Date().toISOString(), before = id ? await one(titleId, "discussions", id) : null;
  const next = { ...(before ?? { id: newId(), titleId, unit, at: progress, kind: "exchange", topic: "open", question: "", body: "", entry_id: null, parent: null, createdAt: stamp }), ...fields, updatedAt: stamp };
  if (!(next.at >= 0 && next.at <= progress)) throw new Error("Choose a point you have already read to.");
  if (before?.kind === "exchange" && next.at < before.at) throw new Error("The question was asked with what you knew at that point, so it cannot move back.");
  return { id: next.id, undo: await save("discussions", next, before) };
}

export async function drop(titleId, store, id) {
  const before = await one(titleId, store, id);
  await commit({}, { [store]: [id] });
  return () => commit({ [store]: [before] });
}

// Keeps what a request was made from, so that an answer can be read hours later, after iOS has closed the app.
export async function ask(titleId, { id, at, material, handles }) {
  const { unit, progress } = await writable(titleId), stamp = new Date().toISOString(), before = id ? await one(titleId, "batches", id) : null;
  if (!(at >= 0 && at <= progress)) throw new Error("Choose a point you have already read to.");
  const next = { ...(before ?? { id: newId(), titleId, unit, at, fingerprint: "", items: [], createdAt: stamp }), material, handles: handles ?? before?.handles ?? noHandles(), updatedAt: stamp };
  await save("batches", next, before);
  return next.id;
}

// Reads an answer into a request that waits for one. Nothing is kept unless all of it can be read.
export async function answer(titleId, batchId, raw) {
  const { records, unit, progress, title, batches } = await writable(titleId), batch = await one(titleId, "batches", batchId);
  if (batch.items.length) throw new Error("This already has an answer.");
  const { items, ignored, fingerprint } = readAnswer(raw, { title: title.title, unit, at: batch.at, view: look(records, progress, batch.at), handles: batch.handles });
  if (batches.some((b) => b.id !== batchId && b.at === batch.at && b.fingerprint === fingerprint)) throw new Refused("You have already added this answer. Nothing was kept.");
  await commit({ batches: [{ ...batch, items, fingerprint, updatedAt: new Date().toISOString() }] });
  return ignored;
}

// The suggestions of one answer, judged against the story as it is now. `at` is where the reader is looking from.
export function review(titleId, batchId, at = null) {
  const known = codex(titleId, at), batch = known?.batches?.find((b) => b.id === batchId);
  if (!batch) return null;
  const then = codex(titleId, batch.at).view;
  return { batch, then, items: check(batch.items, indexOf(then), indexOf(known.view), known.unit) };
}

async function decide(titleId, batchId, change) {
  const found = await writable(titleId), batch = await one(titleId, "batches", batchId);
  if (batch.at > found.progress) throw new Error("You have not read that far yet.");
  const { items, made = [], gone = [], changed = [] } = change(batch, found), stamp = new Date().toISOString(), before = found.added.filter((r) => gone.includes(r.id) || changed.some((c) => c.id === r.id));
  await commit({ batches: [{ ...batch, items, updatedAt: stamp }], knowledge: [...made, ...changed.map((r) => ({ ...r, updatedAt: stamp }))] }, { knowledge: gone });
  return () => commit({ batches: [batch], knowledge: before }, { knowledge: made.map((r) => r.id) });
}
const mark = (from, state) => (titleId, batchId, keys) => decide(titleId, batchId, (batch) => {
  if (batch.items.some((p) => keys.includes(p.key) && !from.includes(p.state))) throw new Error("That has already been decided.");
  return { items: batch.items.map((p) => (keys.includes(p.key) ? { ...p, state } : p)) };
});
export const reject = mark(["pending"], "rejected");
export const reopen = mark(["rejected", "reversed"], "pending");

// Adds suggestions to the codex, along with others they rely on. They stay unverified.
export const take = (titleId, batchId, keys) => decide(titleId, batchId, (batch, { records, progress, unit }) => {
  const view = look(records, progress, batch.at), index = indexOf(view);
  return accept(batch.items, withNeeds(check(batch.items, index, index, unit), keys), view, { titleId, unit, newId, now: new Date() });
});

export const undoTake = (titleId, batchId, key) => decide(titleId, batchId, (batch, found) => { const { items, removed, changed } = takeBack(batch.items, key, found.added); return { items, changed, gone: removed.map((r) => r.id) }; });

export const amend = (titleId, batchId, key, data) => decide(titleId, batchId, (batch, { records, progress }) => {
  const p = batch.items.find((x) => x.key === key), next = clean(p.kind, { ...p.data, ...data }, batch.at), view = look(records, progress, batch.at);
  if (p.state !== "pending") throw new Error("That has already been decided.");
  if ([next.subject?.id, next.object?.id, next.existing ?? undefined].some((i) => i !== undefined && !findEntry(view, i))) throw new Error("Choose something you had already met at that point.");
  return { items: batch.items.map((x) => (x === p ? { ...x, data: next } : x)) };
});

// Everything recorded for a story, as a file the desktop app can open. Never shown on a screen.
export async function forDesktop(titleId) {
  const { title, world, added: mine, records, source } = await writable(titleId);
  return JSON.stringify(worldFor(title, world?.document, mine, records, [...state.journal.values()].filter((e) => e.titleId === titleId), source));
}
