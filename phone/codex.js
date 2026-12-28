// The only module that reads story records on the phone. What is in storage includes chapters the reader has not
// reached, so it never leaves this file: everyone else gets a view from `look`, limited to a point already read.

import { checkWorld } from "./worldfile.js";
import { compose, gather, look, withdraw } from "./knowledge.js";
import { newId, place } from "./model.js";
import { load, loadOne } from "./db.js";
import { commit, onChange, state } from "./store.js";
import { worldId } from "./backup.js";

let held = null, turn = 0;
onChange((changed) => { if (changed.some((s) => ["worlds", "knowledge", "journal"].includes(s))) held = null; });

async function open(titleId) {
  if (held?.titleId === titleId) return held;
  const mine = ++turn, world = await loadOne("worlds", worldId(titleId)), added = (await load(["knowledge"])).knowledge.filter((r) => r.titleId === titleId);
  const source = world?.source ?? titleId, found = { titleId, added, views: new Map(), unit: world ? "chapter" : added[0]?.unit ?? null };
  try {
    found.records = gather(world && checkWorld(world.document), added, (n) => {
      const e = state.journal.get(`${source}-n${n}`);
      return e?.titleId === titleId ? { body: e.body, chapter: e.position?.chapter ?? 0 } : null;
    });
  } catch { found.broken = true; }  // The reason could describe a chapter not reached yet.
  if (mine === turn) held = found;  // A slower, older read must not replace a newer one.
  return found;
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
  return { unit, progress, at: point, now: point === progress, view: held.views.get(point) };
}

export async function record(titleId, input) {
  const { records, unit, broken } = await open(titleId), title = state.titles.get(titleId);
  if (broken) throw new Error("The story records cannot be read, so nothing can be added.");
  const by = unit ?? title.unit, made = compose(input, { records, progress: title.position[by] ?? 0, titleId, unit: by, newId, now: new Date(), where: (n) => place({ [by]: n }, by) });
  await commit({ knowledge: made });
  return () => commit({}, { knowledge: made.map((r) => r.id) });
}

const added = async (titleId, id) => {
  const all = (await open(titleId)).added, found = all.find((r) => r.id === id);
  if (!found) throw new Error("Only what you recorded on this phone can be changed here.");
  return [all, found];
};

export async function reword(titleId, id, { label, value }) {
  const [, before] = await added(titleId, id), next = { ...before, predicate: before.kind === "name" ? before.predicate : label.trim(), value: value.trim(), updatedAt: new Date().toISOString() };
  if (["name", "fact"].includes(next.kind) && !next.value) throw new Error("Write something, or delete it instead.");
  if (["fact", "relationship"].includes(next.kind) && !next.predicate) throw new Error("It needs a label.");
  await commit({ knowledge: [next] });
  return () => commit({ knowledge: [before] });
}

export async function forget(titleId, id) {
  const [all] = await added(titleId, id), { removed, changed } = withdraw(all, id), gone = new Set(removed.map((r) => r.id)), stamp = new Date().toISOString();
  await commit({ knowledge: changed.map((r) => ({ ...r, links: r.links.filter((l) => !gone.has(l.target_id)), updatedAt: stamp })) }, { knowledge: [...gone] });
  return () => commit({ knowledge: [...removed, ...changed] });
}
