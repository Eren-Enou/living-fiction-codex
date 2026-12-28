// The records in memory. They change only after storage has confirmed the write.

import { STORES, exportDocument, merge, planWorld } from "./backup.js";
import { load, save } from "./db.js";
import { advance, reached, setStatus } from "./model.js";

// Story records are left out on purpose. They hold what the reader has not reached, and only codex.js may read them.
const DAILY = ["titles", "sessions", "journal"];
export const state = { titles: new Map(), sessions: new Map(), journal: new Map(), meta: new Map() };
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

export async function commit(puts, removals = {}) {
  await save(puts, removals);
  for (const [store, records] of Object.entries(puts)) if (state[store]) for (const r of records) state[store].set(r.id, r);
  for (const [store, ids] of Object.entries(removals)) if (state[store]) for (const id of ids) state[store].delete(id);
  if (!puts.meta) state.meta.set("changed", { id: "changed", value: new Date().toISOString() });
  other?.postMessage("changed");
  announce([...Object.keys(puts), ...Object.keys(removals)]);
}

export const titles = () => [...state.titles.values()];
export const sessions = (id) => [...state.sessions.values()].filter((s) => !id || s.titleId === id);
export const journal = (id) => [...state.journal.values()].filter((e) => (!id || e.titleId === id) && reached(e, state.titles.get(e.titleId))).sort((a, b) => b.createdAt.localeCompare(a.createdAt));

// Quick taps wait for each other, so that none is lost.
let turn = Promise.resolve();
const inTurn = (work) => { const mine = turn.then(work); turn = mine.catch(() => {}); return mine; };

// Each returns a function that takes it back. `to` gets the title as it is when its turn comes.
export const moveTo = (id, to) => inTurn(async () => {
  const before = state.titles.get(id), { title: next, session, removed } = advance(before, to(before), sessions(id), new Date());
  const touched = session?.id ?? removed, old = touched && state.sessions.get(touched);
  await commit({ titles: [next], sessions: session ? [session] : [] }, { sessions: removed ? [removed] : [] });
  return () => commit({ titles: [before], sessions: old ? [old] : [] }, { sessions: session && !old ? [session.id] : [] });
});

export async function changeStatus(title, status) {
  const before = state.titles.get(title.id);
  await commit({ titles: [setStatus(before, status, new Date())] });
  return () => commit({ titles: [before] });
}

export async function removeTitle(id) {
  const { worlds, knowledge } = await load(["worlds", "knowledge"]), mine = (r) => r.titleId === id;
  const gone = { titles: [state.titles.get(id)], sessions: sessions(id), journal: [...state.journal.values()].filter(mine), worlds: worlds.filter(mine), knowledge: knowledge.filter(mine) };
  await commit({}, Object.fromEntries(STORES.map((s) => [s, gone[s].map((r) => r.id)])));
  return () => commit(gone);
}

export async function removeEntry(id) {
  const gone = state.journal.get(id);
  await commit({}, { journal: [id] });
  return () => commit({ journal: [gone] });
}

export const everything = () => load(STORES);
export const exportAll = async () => exportDocument(await everything(), new Date());
export const exported = () => commit({ meta: [{ id: "exported", value: new Date().toISOString() }] });
export const compare = async (incoming) => merge(await everything(), incoming);
export const compareWorld = async (world) => { const all = await everything(); return (choice) => planWorld(all, world, new Date(), choice); };

// Days since the last export, if anything has changed since. Null when there is nothing to remind about.
export function unsavedDays(now) {
  const changed = state.meta.get("changed")?.value, last = state.meta.get("exported")?.value;
  if (!changed || (last && last >= changed) || !state.titles.size) return null;
  const since = last ?? titles().map((t) => t.createdAt).sort()[0];
  return Math.floor((now - new Date(since)) / 86_400_000);
}
