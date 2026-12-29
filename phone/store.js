// The records in memory. They change only after storage has confirmed the write.

import { ALL, STORES, exportDocument, merge, planWorld } from "./backup.js";
import { load, save } from "./db.js";
import { DEMO } from "./demo.js";
import { advance, reached, setStatus, unsettle } from "./model.js";
import { ratings, tasteId, withDetails, withReason } from "./taste.js";

// Story records are left out on purpose. They hold what the reader has not reached, and only codex.js may read them.
const DAILY = ["titles", "sessions", "journal", "presets", "tastes"];
export const state = { titles: new Map(), sessions: new Map(), journal: new Map(), presets: new Map(), tastes: new Map(), meta: new Map() };
const listeners = new Set();
export const onChange = (listener) => listeners.add(listener);
// Listeners get the names of the stores that changed.
const announce = (changed) => listeners.forEach((l) => l(changed));

const other = "BroadcastChannel" in globalThis ? new BroadcastChannel("codex-phone") : null;
if (other) other.onmessage = () => start().then(() => announce(STORES)).catch(() => {});

export async function start() {
  const found = await load([...DAILY, "meta"]);
  for (const [store, records] of Object.entries(found)) state[store] = new Map(records.map((r) => [r.id, r]));
}

// Remembers what was deleted, without its content, so that an older backup does not bring it back unasked.
// `forget` is for taking back an import: what it added was never the reader's to delete.
export async function commit(puts, removals = {}, { forget = false } = {}) {
  const stamp = new Date().toISOString(), all = [...Object.entries(puts).flatMap(([s, rs]) => rs.map((r) => [s, r])), ...Object.entries(removals).flatMap(([s, ids]) => ids.map((id) => [s, state[s]?.get(id) ?? { id }]))];
  const demo = all.length > 0 && all.every(([s, r]) => (s === "titles" ? r.id : r.titleId) === DEMO), changed = !puts.meta && !demo;
  // A deleted title speaks for everything in it.
  const gone = forget || demo ? [] : Object.entries(removals).filter(([s]) => s === "titles" || !removals.titles?.length).flatMap(([s, ids]) => (s === "deleted" ? [] : ids.map((id) => ({ id: `${s}:${id}`, deletedAt: stamp }))));
  await save({ ...puts, ...(gone.length && { deleted: [...(puts.deleted ?? []), ...gone] }), ...(changed && { meta: [{ id: "changed", value: stamp }] }) }, removals);
  for (const [store, records] of Object.entries(puts)) if (state[store]) for (const r of records) state[store].set(r.id, r);
  for (const [store, ids] of Object.entries(removals)) if (state[store]) for (const id of ids) state[store].delete(id);
  if (changed) state.meta.set("changed", { id: "changed", value: stamp });
  other?.postMessage("changed");
  announce([...Object.keys(puts), ...Object.keys(removals)]);
}

export const titles = () => [...state.titles.values()];
// Asked for everything, both leave out the demo story: it is not the reader's own reading.
export const sessions = (id) => [...state.sessions.values()].filter((s) => (id ? s.titleId === id : s.titleId !== DEMO));
export const journal = (id) => [...state.journal.values()].filter((e) => (id ? e.titleId === id : e.titleId !== DEMO) && reached(e, state.titles.get(e.titleId))).sort((a, b) => b.createdAt.localeCompare(a.createdAt));

// Quick taps wait for each other, so that none is lost.
let turn = Promise.resolve();
const inTurn = (work) => { const mine = turn.then(work); turn = mine.catch(() => {}); return mine; };

// Each returns a function that takes it back. `to` gets the title as it is when its turn comes.
// `more` holds other fields saved in the same write, so that a panel is saved whole or not at all.
export const moveTo = (id, to, more = {}) => inTurn(async () => {
  const before = state.titles.get(id), { title: next, session, removed } = advance({ ...before, ...more }, to(before), sessions(id), new Date());
  const touched = session?.id ?? removed, old = touched && state.sessions.get(touched);
  await commit({ titles: [next], sessions: session ? [session] : [] }, { sessions: removed ? [removed] : [] });
  return () => inTurn(async () => {
    if (state.titles.has(id)) await commit({ titles: [back(before, ["position", "status", "startedAt", "finishedAt", "length"])], sessions: old ? [old] : [] }, { sessions: session && !old ? [session.id] : [] });
  });
});
// The title as it is now, with only these fields as they were. Anything else changed since stays.
const back = (before, fields) => ({ ...unsettle(state.titles.get(before.id), before), ...Object.fromEntries(fields.map((f) => [f, before[f]])), updatedAt: new Date().toISOString() });

export async function changeStatus(title, status) {
  const before = state.titles.get(title.id);
  await commit({ titles: [setStatus(before, status, new Date())] });
  return async () => { if (state.titles.has(title.id)) await commit({ titles: [back(before, ["status", "finishedAt"])] }); };
}

// `change` gets the title as it is when its turn comes, so that two quick changes are both kept.
const describe = (id, change) => inTurn(async () => { if (!state.titles.has(id)) throw new Error("This title is no longer in your library."); await commit({ titles: [{ ...change(state.titles.get(id)), updatedAt: new Date().toISOString() }] }); });
export const setTags = (id, tags) => describe(id, (t) => withDetails(t, { tags }));
export const setReason = (id, event, picks, note) => describe(id, (t) => withReason(t, event, picks, note, new Date()));
export const rated = () => ratings(titles(), journal());

// What the reader says about a tag. `null` takes it back, and their ratings speak again.
export async function setTaste({ name, kind }, stance) {
  const id = tasteId(name), old = state.tastes.get(id), stamp = new Date().toISOString();
  if (stance) await commit({ tastes: [{ id, name, kind, stance, createdAt: old?.createdAt ?? stamp, updatedAt: stamp }] }); else if (old) await commit({}, { tastes: [id] });
  return () => (old ? commit({ tastes: [{ ...old, updatedAt: new Date().toISOString() }] }) : commit({}, { tastes: [id] }));
}

export async function removeTitle(id) {
  const all = await load(STORES), gone = Object.fromEntries(STORES.map((s) => [s, all[s].filter((r) => (s === "titles" ? r.id : r.titleId) === id)]));
  await commit({}, Object.fromEntries(STORES.map((s) => [s, gone[s].map((r) => r.id)])));
  return () => commit(gone);
}

export async function removeEntry(id) {
  const gone = state.journal.get(id);
  await commit({}, { journal: [id] });
  return () => commit({ journal: [gone] });
}

export const everything = () => load(ALL);
export const exportAll = async () => exportDocument(await everything(), new Date());

// Writes an import, and returns a function that takes all of it back, including versions it replaced.
export async function bring(puts) {
  const all = await everything(), before = {}, added = {}, cleared = [];
  for (const [store, records] of Object.entries(puts)) {
    const old = new Map(all[store].map((r) => [r.id, r])), stones = new Map(all.deleted.map((d) => [d.id, d]));
    before[store] = records.map((r) => old.get(r.id)).filter(Boolean);
    added[store] = records.filter((r) => !old.has(r.id)).map((r) => r.id);
    if (store !== "deleted") cleared.push(...records.map((r) => stones.get(`${store}:${r.id}`)).filter(Boolean));
  }
  before.deleted = [...(before.deleted ?? []), ...cleared];
  await commit(puts);
  return () => commit(before, added, { forget: true });
}
export const exported = () => commit({ meta: [{ id: "exported", value: new Date().toISOString() }] });
export const compare = async (incoming) => { const all = await everything(); return (choice) => merge(all, incoming, choice); };
export const compareWorld = async (world) => { const all = await everything(); return (choice) => planWorld(all, world, new Date(), choice); };

// Days since the last export, if anything has changed since. Null when there is nothing to remind about.
export function unsavedDays(now) {
  const changed = state.meta.get("changed")?.value, last = state.meta.get("exported")?.value;
  if (!changed || (last && last >= changed) || !titles().some((t) => t.id !== DEMO)) return null;
  const since = last ?? titles().filter((t) => t.id !== DEMO).map((t) => t.createdAt).sort()[0];
  return Math.floor((now - new Date(since)) / 86_400_000);
}
