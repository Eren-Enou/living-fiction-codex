// Judging an assistant's suggestions against what the reader knows. Pure. Follows codex/review.py and
// codex/proposals.py on the desktop.
//
// A suggestion is checked as of its own point in the story, so its references can only mean what they meant then.
// Nothing here is knowledge until `accept`, and what that makes is never marked as checked.

import { canSupersede, findEntry } from "./knowledge.js";
import { Refused, parse, unnumber } from "./extraction.js";
import { fold } from "./model.js";

export const STATES = { pending: "To decide", accepted: "Added", rejected: "Rejected", reversed: "Taken back" };

// Lookups over one view, by the original ids, which reveals do not change.
export function indexOf(view) {
  const names = new Map(), introduced = new Map(), root = new Map(), kept = new Map(view.duplicates.map((d) => [d.id, d.entry_id]));
  for (const e of view.entries) {
    for (const i of [e.id, ...e.merged_ids]) root.set(i, e.id);
    for (const a of e.history) if (a.kind === "name") {
      const n = fold(a.value), i = a.subject_id;
      names.set(n, (names.get(n) ?? new Set()).add(i));
      introduced.set(i, Math.min(introduced.get(i) ?? Infinity, a.known_from));
    }
  }
  return { view, own: view.ownNames, kept, names, introduced, root, records: view.records };
}

const follow = (index, data) => {
  const on = (ref) => (ref && index.kept.has(ref.id) ? { id: index.kept.get(ref.id) } : ref);
  return { ...data, ...(data.subject && { subject: on(data.subject) }), ...(data.object && { object: on(data.object) }), ...(index.kept.has(data.existing) && { existing: index.kept.get(data.existing) }) };
};

// The one entry this name means, or null if it is unknown or ambiguous.
function lookup(index, name) {
  const wanted = fold(name);
  for (const ids of [[...index.own].filter(([, own]) => fold(own) === wanted).map(([i]) => i), [...(index.names.get(wanted) ?? [])]]) if (ids.length === 1) return ids[0];
  return null;
}

// Settles references written as text. Returns problems with ones that cannot exist here.
export function resolve(records, index, unit) {
  const errors = [], keys = new Map(records.map((r) => [r.key, r])), fresh = new Map();
  for (const r of records) if (r.kind === "entity") fresh.set(fold(r.data.name), [...(fresh.get(fold(r.data.name)) ?? []), r.key]);
  for (const r of records) {
    r.data = follow(index, r.data);
    for (const end of ["subject", "object"]) {
      const ref = r.data[end];
      if (!ref) continue;
      if (ref.id !== undefined) { if (!index.introduced.has(ref.id)) errors.push(`${r.where} refers to an entry that is not known at this ${unit}.`); continue; }
      const existing = lookup(index, ref.name), made = fresh.get(fold(ref.name)) ?? [];
      if (keys.get(ref.name)?.kind === "entity") r.data[end] = { key: ref.name };
      else if (existing !== null && !made.length) r.data[end] = { id: existing };
      else if (made.length === 1 && !index.names.has(fold(ref.name))) r.data[end] = { key: made[0] };
      // Otherwise it stays a name, and the reader settles it.
    }
    for (const l of r.data.links ?? []) {
      if (l.record !== undefined) { if (!index.records.has(l.record)) errors.push(`${r.where} refers to a record that is not known at this ${unit}.`); }
      else if (!keys.has(l.key) || l.key === r.key || keys.get(l.key).kind === "entity") errors.push(`${r.where} refers to a record “${l.key.slice(0, 60)}” that is not in this answer.`);
    }
  }
  return errors;
}

// Turns an answer into suggestions to decide on. Nothing is kept unless all of it can be read.
export function readAnswer(raw, { title, unit, at, view, handles }) {
  const { records, ignored } = parse(raw, title, unit, at);
  unnumber(records, handles);
  const fingerprint = digest(records), errors = resolve(records, indexOf(view), unit);
  if (errors.length) throw new Refused(`The answer refers to things that are not known at this ${unit}. Nothing was kept.`, errors.slice(0, 50));
  return { items: records.map(({ key, kind, data }) => ({ key, kind, data, state: "pending", made: null, also: [] })), ignored, fingerprint };
}

// The same suggestions give the same value however the answer was formatted.
function digest(records) {
  const text = JSON.stringify(records.map((r) => [r.key, r.kind, r.data]));
  let a = 0x811c9dc5, b = 0x1000193;
  for (let i = 0; i < text.length; i++) { a = Math.imul(a ^ text.charCodeAt(i), 0x01000193) >>> 0; b = Math.imul(b + text.charCodeAt(i), 2654435761) >>> 0; b ^= b >>> 15; }
  return `${text.length}-${a.toString(16)}-${(b >>> 0).toString(16)}`;
}

// Each suggestion with problems (it cannot be added), warnings (look first), needs (others it relies on) and ready.
// `index` is the story at the point the answer is for, `later` as the reader is looking at it.
export function check(items, index, later, unit) {
  const list = items.map((p) => ({ ...p, data: follow(index, p.data), made: p.kind === "entity" ? index.kept.get(p.made) ?? p.made : p.made, problems: [], warnings: [], needs: [], duplicates: [], ready: false }));
  const byKey = new Map(list.map((p) => [p.key, p])), ctx = { list, byKey, index, later, early: (n) => `That entry is introduced in ${unit} ${n}, later than this. Change where it is introduced, or change this date.` };
  for (const p of list) if (p.state === "pending") (p.kind === "entity" ? checkEntity : checkRecord)(p, ctx);
  const pending = list.filter((p) => p.state === "pending"), ready = new Set(pending.filter((p) => !p.problems.length && !p.warnings.length).map((p) => p.key));
  for (let size = -1; size !== ready.size;) { size = ready.size; for (const p of pending) if (ready.has(p.key) && !p.needs.every((k) => ready.has(k))) ready.delete(p.key); }
  for (const p of pending) p.ready = ready.has(p.key);
  return list;
}

function checkEntity(p, { list, index, later, early }) {
  const { data } = p;
  if (data.existing !== null) {
    if (!index.introduced.has(data.existing)) p.problems.push("The existing entry you chose is not known at this point.");
    else if (data.known_from < index.introduced.get(data.existing)) p.problems.push(early(index.introduced.get(data.existing)));
    return;
  }
  for (const [id, reason] of similar(data.name, later)) {
    p.duplicates.push({ id, name: later.own.get(id) ?? "", usable: index.introduced.has(id) && index.introduced.get(id) <= data.known_from });
    p.warnings.push(`${later.own.get(id) ?? "An entry"} is already in the codex ${reason}.`);
  }
  if (list.some((o) => o !== p && o.kind === "entity" && ["pending", "accepted"].includes(o.state) && fold(o.data.name) === fold(data.name))) p.warnings.push("Another suggestion here has the same name.");
}

const byIds = ([a], [b]) => (typeof a === typeof b ? (a < b ? -1 : a > b ? 1 : 0) : typeof a === "number" ? -1 : 1);
const SMALL = new Set(["the", "a", "of"]), content = (name) => new Set(name.split(/\s+/).filter((w) => w && !SMALL.has(w))), within = (a, b) => [...a].every((w) => b.has(w));

// Entries with a matching name, at most one for each, as [id, reason].
export function similar(name, index) {
  const found = new Map(), folded = fold(name), words = content(folded), put = (ids, reason) => { for (const [i] of [...ids].map((x) => [x]).sort(byIds)) if (!found.has(index.root.get(i))) found.set(index.root.get(i), [i, reason]); };
  put(index.names.get(folded) ?? [], "with the same name");
  for (const [other, ids] of index.names) {
    const theirs = content(other);
    if ((words.size && theirs.size && (within(words, theirs) || within(theirs, words))) || alike(folded, other, 0.86)) put(ids, "with a similar name");
  }
  return [...found.values()].sort(byIds).slice(0, 5);
}

// Python's SequenceMatcher(None, a, b).ratio() >= least, with quick ways out first.
export function alike(a, b, least) {
  const x = [...a.slice(0, 199)], y = [...b.slice(0, 199)], all = x.length + y.length;
  if (!all) return true;
  if ((2 * Math.min(x.length, y.length)) / all < least) return false;
  const count = new Map();
  for (const c of y) count.set(c, (count.get(c) ?? 0) + 1);
  let shared = 0;
  for (const c of x) { const n = count.get(c) ?? 0; if (n) { shared++; count.set(c, n - 1); } }
  return (2 * shared) / all >= least && (2 * matching(x, y, 0, x.length, 0, y.length)) / all >= least;
}
function matching(x, y, x0, x1, y0, y1) {
  let bx = x0, by = y0, size = 0, before = new Map();
  for (let i = x0; i < x1; i++) {
    const now = new Map();
    for (let j = y0; j < y1; j++) if (x[i] === y[j]) { const k = (before.get(j - 1) ?? 0) + 1; now.set(j, k); if (k > size) [bx, by, size] = [i - k + 1, j - k + 1, k]; }
    before = now;
  }
  return size ? size + matching(x, y, x0, bx, y0, by) + matching(x, y, bx + size, x1, by + size, y1) : 0;
}

function checkRecord(p, ctx) {
  const { data } = p, ends = ["subject", "object"].filter((f) => data[f]).map((f) => end(p, data[f], ctx));
  if (ends.length === 2 && ends[0] !== null && ends[0] === ends[1]) p.problems.push("Both sides are the same entry.");
  for (const l of data.links ?? []) checkLink(p, l, ctx);
  if (!ends.includes(null) && !p.problems.length && known(p, ends, ctx.later)) p.warnings.push("The codex already has this record.");
}

// Checks one reference. Returns the entry's id, something that stands for a new one, or null.
function end(p, ref, { byKey, index, early }) {
  const at = p.data.known_from;
  if (ref.name !== undefined) { p.problems.push(`Choose which entry “${ref.name}” means.`); return null; }
  let id = ref.id;
  if (ref.key !== undefined) {
    const source = byKey.get(ref.key);
    if (source?.kind !== "entity") { p.problems.push("Choose an entry. The one this referred to is not in this answer."); return null; }
    if (["rejected", "reversed"].includes(source.state)) { p.problems.push(`${source.data.name} was not accepted. Choose another entry, or reject this too.`); return null; }
    if (source.state === "pending") {
      p.needs.push(source.key);
      if (at < source.data.known_from) p.problems.push(early(source.data.known_from));
      return source.data.existing ?? `new ${ref.key}`;
    }
    id = source.made;
  }
  if (!index.introduced.has(id)) { p.problems.push("The entry this refers to is no longer in the codex at this point."); return null; }
  if (at < index.introduced.get(id)) p.problems.push(early(index.introduced.get(id)));
  return id;
}

function checkLink(p, link, { byKey, index }) {
  let target, needs = null;
  if (link.key !== undefined) {
    const source = byKey.get(link.key);
    if (!source || source === p || source.kind === "entity") { p.problems.push("The record this replaces is not in this answer. Edit it to remove the link."); return; }
    if (["rejected", "reversed"].includes(source.state)) { p.problems.push("The record this replaces was not accepted. Edit it to remove the link."); return; }
    if (source.state === "pending") { needs = source.key; target = { basis: "narrative", status: "unverified", ...source.data }; } else target = index.records.get(source.made);
  } else target = index.records.get(link.record);
  if (!target) { p.problems.push("The record this replaces is no longer in the codex. Edit it to remove the link."); return; }
  if (needs) p.needs.push(needs);
  if (link.mode === "conflicts") return;
  if (!canSupersede(p.data.basis ?? "narrative", target.basis)) p.problems.push("A theory or interpretation cannot replace what the text states. Mark them as conflicting instead.");
  if (target.known_from > p.data.known_from) p.problems.push("This is dated before the record it replaces.");
  if (target.status === "verified") p.warnings.push("This replaces a record you verified.");
}

function known(p, ends, index) {
  if (ends.some((e) => !index.root.has(e))) return false;
  const [subject, object] = ends.map((e) => index.root.get(e)), { data } = p;
  return [...index.records.values()].some((a) => a.kind === p.kind && a.subject === subject && (a.object === null || a.object === object) && fold(a.value) === fold(data.value ?? "") && (a.kind === "name" || fold(a.predicate) === fold(data.predicate ?? "")));
}

export function nameOf(p) {
  return p.kind === "entity" ? p.data.name : `${p.data.predicate || p.kind}${p.data.value ? `: ${p.data.value.slice(0, 60)}` : ""}`;
}

// A suggestion with everything it relies on that has not been decided yet.
export function withNeeds(list, keys) {
  const byKey = new Map(list.map((p) => [p.key, p])), all = new Set(), add = (k) => { if (!all.has(k)) { all.add(k); byKey.get(k).needs.forEach(add); } };
  keys.forEach(add);
  return [...all];
}

// Makes knowledge from suggestions, all of them or none. Returns { made, items } to be stored together.
export function accept(items, keys, view, { titleId, unit, newId, now }) {
  const index = indexOf(view), list = check(items, index, index, unit), chosen = list.filter((p) => keys.includes(p.key)), stamp = now.toISOString(), title = new Map(list.map((p) => [p.key, nameOf(p)]));
  if (!chosen.length || chosen.some((p) => p.state !== "pending")) throw new Refused("That has already been decided.");
  const errors = [...chosen.flatMap((p) => p.problems.map((why) => `${title.get(p.key)}: ${why}`)), ...chosen.flatMap((p) => p.needs.filter((k) => !keys.includes(k)).map((k) => `${title.get(p.key)} depends on ${title.get(k)}. Accept that too.`))];
  if (errors.length) throw new Refused("Nothing was added.", errors);
  const made = [], done = new Map(list.filter((p) => p.state === "accepted").map((p) => [p.key, p.made])), result = new Map(), base = { titleId, unit, createdAt: stamp, updatedAt: stamp };
  const assertion = (quote, fields) => { const r = { id: newId(), type: "assertion", ...base, predicate: "", value: "", object_id: null, basis: "narrative", links: [], ...fields, origin: "ai", checked: false, source_note: quote }; made.push(r); return r; };
  for (const p of [...chosen.filter((x) => x.kind === "entity"), ...chosen.filter((x) => x.kind !== "entity")]) {
    const { data } = p, at = { known_from: data.known_from };
    if (p.kind !== "entity") {
      const id = (ref) => (ref.id !== undefined ? ref.id : done.get(ref.key));
      const r = assertion(data.quote, { ...at, kind: p.kind, subject_id: id(data.subject), object_id: data.object ? id(data.object) : null, predicate: data.predicate ?? "", value: data.value ?? "", basis: data.basis ?? "narrative" });
      done.set(p.key, r.id);
      result.set(p.key, { made: r.id, also: [] });
    } else if (data.existing === null) {
      const entity = { id: newId(), type: "entity", ...base, kind: data.kind, introduced_in: data.known_from };
      made.push(entity);
      const also = [assertion(data.quote, { ...at, kind: "name", subject_id: entity.id, predicate: "primary", value: data.name })];
      if (data.description) also.push(assertion(data.quote, { ...at, kind: "fact", subject_id: entity.id, predicate: "description", value: data.description }));
      done.set(p.key, entity.id);
      result.set(p.key, { made: entity.id, also: also.map((r) => r.id) });
    } else {
      // The reader says this is someone they already know: only what is new about them is kept.
      const mine = findEntry(view, data.existing).history.filter((a) => a.subject === index.root.get(data.existing)), has = (kind, value) => mine.some((a) => a.kind === kind && fold(a.value) === fold(value)), also = [];
      if (!has("name", data.name)) also.push(assertion(data.quote, { ...at, kind: "name", subject_id: data.existing, predicate: "alias", value: data.name }));
      if (data.description && !has("fact", data.description)) also.push(assertion(data.quote, { ...at, kind: "fact", subject_id: data.existing, predicate: "description", value: data.description }));
      done.set(p.key, data.existing);
      result.set(p.key, { made: data.existing, also: also.map((r) => r.id) });
    }
  }
  for (const p of chosen) for (const l of p.data.links ?? []) {
    const source = made.find((r) => r.id === done.get(p.key)), target_id = l.record !== undefined ? l.record : done.get(l.key);
    source.links = [...source.links.filter((x) => x.target_id !== target_id), { target_id, mode: l.mode }];
  }
  return { made, items: items.map((p) => (result.has(p.key) ? { ...p, data: list.find((x) => x.key === p.key).data, state: "accepted", ...result.get(p.key) } : p)) };
}

// Undoes one accepted suggestion later on. What the reader has changed, checked or built on is not touched.
export function takeBack(items, key, added) {
  const p = items.find((x) => x.key === key), own = p.kind !== "entity" || p.data.existing === null ? [p.made, ...p.also] : p.also, gone = new Set(own), mine = added.filter((r) => gone.has(r.id));
  if (mine.some((r) => r.checked || r.updatedAt !== r.createdAt)) throw new Error("You have checked or changed this since. Delete it in the codex instead.");
  if (added.some((r) => !gone.has(r.id) && ([r.subject_id, r.object_id, r.gone_id, r.kept_id].some((i) => gone.has(i)) || r.links?.some((l) => gone.has(l.target_id) && l.mode !== "conflicts")))) throw new Error("Other records rely on this. Take those back or delete them first.");
  return { removed: mine, changed: added.filter((r) => !gone.has(r.id) && r.links?.some((l) => gone.has(l.target_id))).map((r) => ({ ...r, links: r.links.filter((l) => !gone.has(l.target_id)) })),
    items: items.map((x) => (x === p ? { ...x, state: "reversed", made: null, also: [] } : x)) };
}

// Pairs of entries of one kind whose names suggest they were written down twice, likeliest first.
export function suspects(view, limit = 10) {
  const names = new Map(), words = new Map(), starts = new Map(), found = new Map(), key = (kind, s) => `${kind} ${s}`, push = (map, k, v) => map.set(k, [...(map.get(k) ?? []), v]);
  const pair = (a, b, score) => { if (a === b) return; const [x, y] = [[a], [b]].sort(byIds).flat(), k = JSON.stringify([x, y]); if (score > (found.get(k)?.score ?? 0)) found.set(k, { a: x, b: y, score }); };
  for (const e of view.entries) for (const n of new Set([e.name, ...e.aliases].map(fold))) names.set(key(e.kind, n), { kind: e.kind, name: n, ids: [...(names.get(key(e.kind, n))?.ids ?? []), e.id] });
  for (const { kind, name, ids } of names.values()) {
    for (const a of ids) for (const b of ids) pair(a, b, 3);
    const own = new Set(name.split(/\s+/).filter((w) => w && !["the", "a", "an", "of", "and"].includes(w)));
    if (own.size) { push(starts, key(kind, name.slice(0, 2)), { name, ids }); for (const w of own) push(words, key(kind, w), { own, ids }); }
  }
  // A shared surname or title says little.
  for (const group of words.values()) if (group.length <= 12) group.forEach((x, i) => group.slice(i + 1).forEach((y) => { if (within(x.own, y.own) || within(y.own, x.own)) for (const a of x.ids) for (const b of y.ids) pair(a, b, 2); }));
  for (const group of starts.values()) group.slice(0, 80).forEach((x, i, some) => some.slice(i + 1).forEach((y) => {
    if (Math.abs(x.name.length - y.name.length) < 3 && x.name.length > 4 && !/\d$/.test(x.name) && alike(x.name, y.name, 0.9)) for (const a of x.ids) for (const b of y.ids) pair(a, b, 1);
  }));
  return [...found.values()].sort((x, y) => y.score - x.score || byIds([x.a], [y.a]) || byIds([x.b], [y.b])).slice(0, limit).map(({ a, b }) => ({ a, b }));
}
