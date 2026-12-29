// Files in and out. Everything read here is untrusted: it is checked field by field and rebuilt.

import { ENTRY_KINDS, BASES, MODES, visibleKnowledge } from "./knowledge.js";
import { FORMATS, KINDS, OUTCOMES, STATUS, UNITS, fold, isPosition, reached, webLink } from "./model.js";
import { Damaged, checkAdded, checkWorld } from "./worldfile.js";
import { MAX_RECORDS, clean } from "./extraction.js";
import { STATES } from "./review.js";
import { TOPICS } from "./talk.js";
import { holds } from "./transfer.js";
import { DEMO } from "./demo.js";
import { MOST_TAGS, STANCES, TAGS, WHY, addTag, tasteId, withDetails } from "./taste.js";

export const FORMAT = "codex-phone", VERSION = 5;  // 2 added `knowledge`, and `source` in a world. 3 added `discussions` and `batches`, 4 `presets` and `deleted`, 5 `tastes`, and `tags` and `reasons` in a title. Older ones are still read.
export const STORES = ["titles", "sessions", "journal", "worlds", "knowledge", "discussions", "batches", "presets", "tastes"];
export const ALL = [...STORES, "deleted"];  // `deleted` holds which records were deleted and when: [{ id: "journal:…", deletedAt }].
const MAX_TASTE_ID = 4096;

export const exportDocument = (records, now) => ({
  format: FORMAT, version: VERSION, exportedAt: now.toISOString(),
  // The demo story is not the reader's own.
  ...Object.fromEntries(ALL.map((s) => [s, records[s].filter((r) => (s === "titles" ? r.id : r.titleId) !== DEMO)])),
});

// { world } for a story from the desktop app, or { records } for a copy of a phone library.
export function readFile(text) {
  let file;
  try { file = JSON.parse(text); } catch { throw new Error("This is not a Codex file, or it was cut short."); }
  if (file?.format === "codex-world") {
    try { return { world: checkWorld(file) }; } catch (problem) { return damaged(problem); }
  }
  if (file?.format !== FORMAT) throw new Error("This is not a Codex file.");
  if (![1, 2, 3, 4, VERSION].includes(file.version)) throw new Error("This file comes from a newer version of the app. Update the app first.");
  if (file.version === 1) file.knowledge = [];
  if (file.version < 3) file.discussions = file.batches = [];
  if (file.version < 4) file.presets = file.deleted = [];
  if (file.version < 5) file.tastes = [];
  const out = {};
  for (const store of ALL) {
    if (!Array.isArray(file[store])) damaged(`its ${store} are missing`);
    out[store] = file[store].map((r, i) => {
      try { return CLEAN[store](object(r)); } catch (problem) { return damaged(`${store}, item ${i + 1}: ${problem.message}`); }
    });
    if (new Set(out[store].map((r) => r.id)).size !== out[store].length) damaged(`${store} repeats a record`);
  }
  const ids = new Set(out.titles.map((t) => t.id));
  for (const store of STORES.slice(1)) for (const r of out[store]) if ((r.titleId ?? null) !== null && !ids.has(r.titleId)) damaged(`its ${store} belong to no title`);
  for (const id of ids) try { checkAdded(ofTitle(out.knowledge, id), ofTitle(out.worlds, id)[0]?.document); } catch (problem) { damaged(problem); }
  // A file from before tags existed must not look as if the reader had removed them.
  Object.defineProperty(out, "untagged", { value: file.version < 5 });
  return { records: out };
}

const damaged = (why) => { throw new Error(`This file is damaged, so nothing was imported (${why.message ?? why}).`); };
const need = (ok, what) => { if (!ok) throw new Error(`${what} is not right`); };
const ofTitle = (records, id) => records.filter((r) => r.titleId === id);

const object = (r) => { need(r && typeof r === "object" && !Array.isArray(r), "a record"); return r; };
const text = (r, k, most = 1_000_000) => { const v = r[k] ?? ""; need(typeof v === "string" && v.length <= most, k); return v; };
const name = (r, k) => { const v = text(r, k, 500); need(v.trim(), k); return v; };
const time = (r, k, optional) => {
  if (optional && (r[k] ?? null) === null) return null;
  need(typeof r[k] === "string" && !Number.isNaN(Date.parse(r[k])), k);
  return new Date(r[k]).toISOString();  // One form, so that times can be compared as text.
};
const pick = (r, k, choices, optional) => { if (optional && (r[k] ?? null) === null) return null; need(typeof r[k] === "string" && Object.hasOwn(choices, r[k]), k); return r[k]; };
const flag = (r, k) => { need(typeof r[k] === "boolean", k); return r[k]; };
const point = (r, k) => { need(isPosition(r[k]), k); return r[k]; };
const position = (r, k) => {
  const p = object(r[k]);
  return Object.fromEntries(["volume", "chapter", "page"].map((u) => { const v = p[u] ?? null; need(v === null || isPosition(v), k); return [u, v]; }));
};
// A record made on the desktop has a number, one made on the phone has text.
const reference = (r, k, optional) => { if (optional && (r[k] ?? null) === null) return null; need(Number.isSafeInteger(r[k]) || (typeof r[k] === "string" && r[k] && r[k].length <= 500), k); return r[k]; };

const tags = (found) => { need(Array.isArray(found) && found.length <= MOST_TAGS, "tags"); return found.reduce((all, t) => { need(typeof object(t).name === "string", "a tag"); return addTag(all, pick(t, "kind", TAGS), t.name); }, []); };
const reasons = (found) => {
  need(Array.isArray(found) && found.length <= 1000, "reasons");
  return found.map((r) => {
    const event = pick(object(r), "event", WHY);
    need(Array.isArray(r.picks) && r.picks.every((p) => typeof p === "string" && Object.hasOwn(WHY[event], p)), "a reason");
    return { event, picks: [...new Set(r.picks)], note: text(r, "note", 4000), at: time(r, "at"), ...(r.past === true && { past: true }) };
  });
};

const CLEAN = {
  titles: (r) => {
    const length = r.length ?? null, cover = text(r, "cover");
    need(length === null || isPosition(length), "length");
    need(!cover || /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(cover), "cover");
    const title = { id: name(r, "id"), title: name(r, "title"), author: text(r, "author", 500), format: pick(r, "format", FORMATS), status: pick(r, "status", STATUS),
      ongoing: flag(r, "ongoing"), unit: pick(r, "unit", UNITS), length, position: position(r, "position"), link: webLink(text(r, "link", 4000)), cover,
      createdAt: time(r, "createdAt"), startedAt: time(r, "startedAt", true), finishedAt: time(r, "finishedAt", true), updatedAt: time(r, "updatedAt") };
    return withDetails(r.unsure === true ? { ...title, unsure: true } : title, { tags: tags(r.tags ?? []), reasons: reasons(r.reasons ?? []) });
  },
  sessions: (r) => ({ id: name(r, "id"), titleId: name(r, "titleId"), unit: pick(r, "unit", UNITS), from: position(r, "from"), to: position(r, "to"),
    ...(r.setup === true && { setup: true }), startedAt: time(r, "startedAt"), endedAt: time(r, "endedAt"), updatedAt: time(r, "updatedAt") }),
  journal: (r) => {
    const rating = r.rating ?? null;
    need(rating === null || [1, 2, 3, 4, 5].includes(rating), "rating");
    return { id: name(r, "id"), titleId: r.titleId == null ? null : name(r, "titleId"), kind: pick(r, "kind", KINDS), body: text(r, "body"),
      position: r.position == null ? null : position(r, "position"), unit: pick(r, "unit", UNITS, true), rating, outcome: pick(r, "outcome", OUTCOMES, true),
      createdAt: time(r, "createdAt"), updatedAt: time(r, "updatedAt") };
  },
  worlds: (r) => {
    const titleId = name(r, "titleId");
    need(r.id === worldId(titleId), "id");  // One world for each title.
    return { id: r.id, titleId, source: text(r, "source", 500) || titleId, document: checkWorld(r.document), updatedAt: time(r, "updatedAt") };
  },
  knowledge: (r) => {
    const base = { id: name(r, "id"), titleId: name(r, "titleId"), type: pick(r, "type", { entity: 1, assertion: 1, merge: 1 }), unit: pick(r, "unit", UNITS), createdAt: time(r, "createdAt"), updatedAt: time(r, "updatedAt") };
    if (base.type === "entity") return { ...base, kind: pick(r, "kind", ENTRY_KINDS), introduced_in: point(r, "introduced_in") };
    if (base.type === "merge") return { ...base, gone_id: reference(r, "gone_id"), kept_id: reference(r, "kept_id") };
    need(Array.isArray(r.links), "links");
    return { ...base, kind: pick(r, "kind", { name: 1, fact: 1, relationship: 1, identity: 1 }), subject_id: reference(r, "subject_id"), object_id: reference(r, "object_id", true),
      predicate: text(r, "predicate", 500), value: text(r, "value"), known_from: point(r, "known_from"), basis: pick(r, "basis", BASES),
      links: r.links.map((l) => ({ target_id: reference(object(l), "target_id"), mode: pick(l, "mode", MODES) })),
      ...(r.origin === "ai" && { origin: "ai", checked: flag(r, "checked"), source_note: text(r, "source_note", 4000) }) };
  },
  discussions: (r) => ({ id: name(r, "id"), titleId: name(r, "titleId"), unit: pick(r, "unit", UNITS), at: point(r, "at"), kind: pick(r, "kind", { exchange: 1, reflection: 1 }), topic: pick(r, "topic", TOPICS), question: text(r, "question"), body: text(r, "body"),
    entry_id: reference(r, "entry_id", true), parent: r.parent == null ? null : name(r, "parent"), createdAt: time(r, "createdAt"), updatedAt: time(r, "updatedAt") }),
  batches: (r) => {
    const at = point(r, "at"), handles = object(r.handles), keys = new Set();
    const numbers = (k) => { need(Array.isArray(handles[k]) && handles[k].every((h) => Array.isArray(h) && h.length === 2 && Number.isSafeInteger(h[0]) && h[0] > 0 && typeof h[1] === "string" && h[1] && h[1].length <= 500), "handles"); return handles[k].map(([n, id]) => [n, id]); };
    need(Array.isArray(r.items) && r.items.length <= MAX_RECORDS, "items");
    return { id: name(r, "id"), titleId: name(r, "titleId"), unit: pick(r, "unit", UNITS), at, material: text(r, "material"), fingerprint: text(r, "fingerprint", 100), handles: { entries: numbers("entries"), records: numbers("records") },
      items: r.items.map((i) => {
        const key = name(object(i), "key"), kind = pick(i, "kind", { entity: 1, name: 1, fact: 1, relationship: 1, identity: 1 }), state = pick(i, "state", STATES), made = reference(i, "made", true);
        need(!keys.has(key) && (state === "accepted") === (made !== null) && Array.isArray(i.also), "a suggestion");
        keys.add(key);
        return { key, kind, data: clean(kind, i.data, at), state, made, also: i.also.map((id) => { need(typeof id === "string" && id && id.length <= 500, "also"); return id; }) };
      }), createdAt: time(r, "createdAt"), updatedAt: time(r, "updatedAt") };
  },
  presets: (r) => ({ id: name(r, "id"), topic: pick(r, "topic", TOPICS), text: text(r, "text", 4000), createdAt: time(r, "createdAt"), updatedAt: time(r, "updatedAt") }),
  tastes: (r) => {
    const word = name(r, "name");
    const kind = pick(r, "kind", TAGS);
    need(kind !== "own" && r.id && r.id === tasteId(word) && r.id.length <= MAX_TASTE_ID, "a preference");
    return { id: r.id, name: word, kind, stance: pick(r, "stance", STANCES), createdAt: time(r, "createdAt"), updatedAt: time(r, "updatedAt") };
  },
  deleted: (r) => {
    // Normalization can expand a single character into many code points.
    const id = text(r, "id", MAX_TASTE_ID + "tastes:".length), at = id.indexOf(":"), store = id.slice(0, at);
    need(STORES.includes(store) && id.length > at + 1 && (store === "tastes" || id.length <= 600), "id");
    return { id, deletedAt: time(r, "deletedAt") };
  },
};

export const worldId = (titleId) => `${titleId}-world`;

// Built from the story, so that importing it again finds the same title.
export const sourceOf = ({ fiction }) => `desktop-${hash(`${fiction.title}\n${fiction.author ?? ""}`)}`;

function hash(value) {
  let a = 0xdeadbeef, b = 0x41c6ce57;
  for (let i = 0; i < value.length; i++) {
    const c = value.charCodeAt(i);
    a = Math.imul(a ^ c, 2654435761); b = Math.imul(b ^ c, 1597334677);
  }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return (b >>> 0).toString(16).padStart(8, "0") + (a >>> 0).toString(16).padStart(8, "0");
}

const JUMP = 20;  // Moving further than this at once was setting progress, not reading.
const EARLY = "2000-01-01T00:00:00.000Z";
const chapter = (n) => ({ volume: null, chapter: n, page: null });
const when = (value) => { const t = Date.parse(value ?? ""); return Number.isNaN(t) ? EARLY : new Date(t).toISOString(); };

// What a desktop story becomes under one title.
function unpack({ fiction, tables }, source, titleId) {
  const sessions = (tables.reading_sessions ?? []).map((r, i) => {
    const read = when(r.read_at);
    return { id: `${source}-s${i + 1}`, titleId, unit: "chapter", from: chapter(r.from_chapter), to: chapter(r.to_chapter),
      ...((r.to_chapter - r.from_chapter > JUMP || r.to_chapter <= r.from_chapter) && { setup: true }), startedAt: read, endedAt: read, updatedAt: read };
  });
  const journal = (tables.notes ?? []).map((r) => ({ id: `${source}-n${r.id}`, titleId, kind: "thought", body: r.body, position: chapter(r.chapter), unit: "chapter",
    rating: null, outcome: null, createdAt: when(r.created_at), updatedAt: when(r.created_at) }));
  const times = [...sessions, ...journal].map((r) => r.updatedAt).sort(), first = times[0] ?? EARLY, last = times.at(-1) ?? first;
  const title = { id: titleId, title: fiction.title.trim().slice(0, 500), author: (fiction.author ?? "").slice(0, 500), format: "serial", status: fiction.status, ongoing: fiction.status !== "completed", unit: "chapter", length: null,
    position: chapter(fiction.current_chapter), link: webLink(fiction.source_url ?? ""), cover: "", createdAt: first, startedAt: sessions[0]?.startedAt ?? null,
    finishedAt: fiction.status === "completed" ? last : null, updatedAt: last };
  return { title, sessions, journal };
}

const none = () => Object.fromEntries(ALL.map((s) => [s, []]));
const stones = (current) => new Map((current.deleted ?? []).map((d) => [d.id, d.deletedAt]));

// What importing a desktop story would do here. `choice` answers the questions it raises:
//   join      put it with the title of the same name (default), or beside it
//   progress  "here" (default) or "file", when the file is further along
//   records   "here" or "file", when they differ. The default never loses anything
// Nothing written on the phone is ever replaced.
export function planWorld(current, world, now, choice = {}) {
  const source = sourceOf(world), stamp = now.toISOString(), puts = none(), questions = {}, notes = [];
  const holder = current.worlds.find((w) => w.source === source || w.titleId === source)?.titleId ?? source;
  let title = current.titles.find((t) => t.id === holder);
  if (!title) {
    const free = (t) => t.id !== DEMO && fold(t.title) === fold(world.fiction.title.trim()) && t.unit === "chapter" && !ofTitle(current.worlds, t.id).length && ["knowledge", "discussions", "batches"].every((s) => ofTitle(current[s], t.id).every((r) => r.unit === "chapter"));
    const alike = current.titles.find(free);
    if (alike) questions.join = true;
    if (alike && choice.join !== false) title = alike;
  }
  const made = unpack(world, source, title?.id ?? source), gone = stones(current), left = (store, r) => !gone.has(`${store}:${r.id}`);
  if (!made.journal.every((r) => left("journal", r))) notes.push("Notes you deleted on this phone stay deleted.");
  made.journal = made.journal.filter((r) => left("journal", r)); made.sessions = made.sessions.filter((r) => left("sessions", r));
  const record = { id: worldId(made.title.id), titleId: made.title.id, source, document: world, updatedAt: stamp };
  if (!title) return { title: made.title, isNew: true, puts: { ...puts, titles: [made.title], sessions: made.sessions, journal: made.journal, worlds: [record] }, questions, notes };

  const here = title.position.chapter ?? 0, there = world.fiction.current_chapter;
  if (there > here) {
    questions.progress = { here, there };
    if (choice.progress === "file") puts.titles.push({ ...title, position: { ...title.position, chapter: there }, status: title.status === "planned" ? "reading" : title.status, updatedAt: stamp });
  } else if (there < here) notes.push(`You are further along on this phone, so your place stays at chapter ${here}.`);

  // Reading recorded on the phone is not counted again.
  const mine = ofTitle(current.sessions, title.id), known = new Set(mine.map((s) => s.id)), own = mine.filter((s) => !s.id.startsWith("desktop-") && !s.setup && s.unit === "chapter");
  puts.sessions = made.sessions.filter((s) => !known.has(s.id) && !own.some((o) => s.from.chapter < o.to.chapter && o.from.chapter < s.to.chapter));
  const entries = new Map(current.journal.map((e) => [e.id, e]));
  let edited = false;
  for (const e of made.journal) {
    const old = entries.get(e.id);
    if (!old) puts.journal.push(e);
    else if (old.body !== e.body || old.position?.chapter !== e.position.chapter) {
      if (old.updatedAt === old.createdAt) puts.journal.push({ ...old, body: e.body, position: e.position });
      else edited = edited || (old.position?.chapter ?? 0) <= here;
    }
  }
  if (edited) notes.push("Notes you changed on this phone stay as they are.");

  const held = ofTitle(current.worlds, title.id)[0], added = ofTitle(current.knowledge, title.id);
  if (!held) { if (holds(world, added)) notes.push("This file already holds what you recorded on this phone, so its story records were not added."); else puts.worlds.push(record); }
  else if (JSON.stringify(held.document) !== JSON.stringify(world)) {
    if (holds(world, added)) notes.push("This file already holds what you recorded on this phone, so adding it here would double it. The story records here were kept.");
    else if (!anchored(added, held.document, world)) notes.push("What you recorded on this phone belongs to story records that this file does not have. The story records here were kept.");
    else {
      if (loses(held.document, world)) questions.records = true;
      if (choice.records ? choice.records === "file" : !questions.records) puts.worlds.push(record);
    }
  }
  return { title, isNew: false, puts, questions, notes };
}

const table = (world, t) => world.tables[t] ?? [];
const loses = (old, next) => ["entities", "assertions"].some((t) => { const ids = new Set(table(next, t).map((r) => r.id)); return table(old, t).some((r) => !ids.has(r.id)); });

function changesVerifiedWorld(old, next) {
  const byId = new Map(table(next, "assertions").map((r) => [r.id, r]));
  return table(old, "assertions").some((r) => {
    const replacement = byId.get(r.id);
    return r.status === "verified" && (!replacement || changesFact(r, replacement));
  });
}

// Are the desktop records that phone records point at still the same ones? Another database may use the same numbers.
function anchored(added, old, next) {
  const names = (w, id) => table(w, "assertions").filter((a) => a.kind === "name" && a.subject_id === id), get = (w, t, id) => table(w, t).find((r) => r.id === id);
  const sameEntity = (id) => {
    if (!get(next, "entities", id)) return false;
    const before = names(old, id), after = names(next, id);
    return before.some((a) => after.some((b) => fold(a.value) === fold(b.value) || (a.id === b.id && a.created_at && a.created_at === b.created_at)));
  };
  const sameRecord = (id) => {
    const a = get(old, "assertions", id), b = get(next, "assertions", id);
    return Boolean(a && b && a.kind === b.kind && (a.value === b.value || a.known_from === b.known_from) && sameEntity(a.subject_id));
  };
  return added.filter((r) => r.type === "merge").every((r) => [r.gone_id, r.kept_id].filter(Number.isInteger).every(sameEntity)) && added.filter((r) => r.type === "assertion").every((r) => [r.subject_id, r.object_id].filter(Number.isInteger).every(sameEntity)
    && r.links.map((l) => l.target_id).filter(Number.isInteger).every(sameRecord));
}

// The same content, in whatever order its parts were written.
const plain = (r) => JSON.stringify(r, (_, v) => (v && typeof v === "object" && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1))) : v));
const alike = (a, b) => JSON.stringify(a) === JSON.stringify(b) || (JSON.stringify(a).length === JSON.stringify(b).length && plain(a) === plain(b));

function changesFact(old, next) {
  return ["kind", "subject_id", "object_id", "predicate", "value", "basis", "known_from"].some((key) => old[key] !== next[key]);
}

// A timestamp cannot verify new wording or turn an assistant's suggestion into a reader's fact.
function protectedChange(old, next) {
  if (old.type !== next.type || old.unit !== next.unit) return true;
  if (old.type !== "assertion") return false;
  if (old.origin === "ai" && next.origin !== "ai") return true;
  if (old.basis !== "narrative" || (old.origin === "ai" && !old.checked && !next.checked)) return false;
  return changesFact(old, next) || !alike(old.links, next.links);
}

function visibleRecords(records, titles) {
  const visible = new Set();
  for (const id of new Set(records.knowledge.map((r) => r.titleId))) {
    const added = ofTitle(records.knowledge, id);
    const world = ofTitle(records.worlds, id)[0]?.document;
    const progress = titles.get(id)?.position[added[0].unit] ?? 0;
    for (const key of visibleKnowledge(world, added, progress)) visible.add(key);
  }
  return visible;
}

// A newer copy wins unless it conflicts with verified knowledge or belongs to a different story.
// What was deleted here after the file's version was written stays deleted, unless choice.deleted is "back".
export function merge(current, incoming, choice = {}) {
  if (incoming.untagged) {
    const here = new Map(current.titles.map((t) => [t.id, t]));
    incoming = { ...incoming, titles: incoming.titles.map((t) => withDetails(t, here.get(t.id) ?? {})) };
  }
  const puts = none(), counts = Object.fromEntries(STORES.map((s) => [s, { added: 0, updated: 0, older: 0, kept: 0, deleted: 0 }])), notes = [], gone = stones(current);
  const kept = new Set(), verdicts = new Map(), lost = new Set(), here = new Set(current.titles.map((t) => t.id)), was = (store, r) => (gone.get(`${store}:${r.id}`) ?? "") >= r.updatedAt;
  // Use the earlier position on either side, even when importing a change of progress.
  const byId = new Map(current.titles.map((t) => [t.id, t]));
  for (const t of incoming.titles) {
    const old = byId.get(t.id);
    const position = old ? Object.fromEntries(Object.keys(UNITS).map((u) => [u, Math.min(old.position[u] ?? 0, t.position[u] ?? 0)])) : t.position;
    byId.set(t.id, { ...t, position });
  }
  const visible = visibleRecords(incoming, byId), existing = visibleRecords(current, byId);
  const tells = (store, r, keys) => {
    const title = byId.get(r.titleId);
    if (store === "journal") return reached(r, title);
    if (store === "knowledge") return keys.has(r.id);
    if (store === "batches" || store === "discussions") return r.at <= (title?.position[r.unit] ?? 0);
    return true;
  };
  const shown = new Set(), conflicts = new Set();
  for (const t of incoming.titles) if (!here.has(t.id) && was("titles", t)) lost.add(t.id);
  for (const store of STORES) {
    const mine = new Map(current[store].map((r) => [r.id, r]));
    for (const r of incoming[store]) {
      const old = mine.get(r.id);
      const same = old && alike(old, r), deleted = !old && (was(store, r) || lost.has(store === "titles" ? r.id : r.titleId));
      if (tells(store, r, visible) && (!old || tells(store, old, existing))) shown.add(r);
      if (deleted && shown.has(r)) counts[store].deleted++;
      const newer = old && r.updatedAt > old.updatedAt;
      if (old && (old.titleId !== r.titleId || (newer && store === "knowledge" && protectedChange(old, r)) ||
        (newer && store === "worlds" && changesVerifiedWorld(old.document, r.document)))) {
        conflicts.add(r);
        if (store === "knowledge" || store === "worlds") kept.add(r.titleId);
        continue;
      }
      verdicts.set(r, !old ? (deleted && choice.deleted !== "back" ? "deleted" : "added") : same ? "kept" : newer ? "updated" : "older");
    }
  }
  // Story records only make sense together. If the two sides do not fit, the ones here stay.
  for (const { id, title } of incoming.titles) {
    const after = (store) => { const all = new Map(ofTitle(current[store], id).map((r) => [r.id, r])); for (const r of ofTitle(incoming[store], id)) if (["added", "updated"].includes(verdicts.get(r))) all.set(r.id, r); return [...all.values()]; };
    const held = ofTitle(current.worlds, id)[0]?.document, world = after("worlds")[0]?.document, added = after("knowledge");
    try {
      checkAdded(added, world);
      if (held && world !== held && !anchored(ofTitle(current.knowledge, id), held, world)) throw new Damaged("");
      const theirs = ofTitle(incoming.worlds, id)[0]?.document;
      if (theirs && world && world !== theirs && !anchored(ofTitle(incoming.knowledge, id), theirs, world)) throw new Damaged("");
    } catch (problem) {
      if (!(problem instanceof Damaged)) throw problem;
      kept.add(id);
      if (incoming.worlds.some((r) => r.titleId === id) || incoming.knowledge.some((r) => r.titleId === id && shown.has(r))) {
        notes.push(`The story records for ${title} do not fit with the ones here, so yours were kept.`);
      }
    }
  }
  for (const store of STORES) for (const r of incoming[store]) {
    const does = conflicts.has(r) || (kept.has(r.titleId) && ["worlds", "knowledge", "batches"].includes(store)) ? "kept" : verdicts.get(r);
    if (["added", "updated"].includes(does)) puts[store].push(r);
    if (does !== "deleted" && shown.has(r)) counts[store][does]++;
  }
  if ([...conflicts].some((r) => shown.has(r))) notes.push("Some records conflict with verified knowledge or belong to another story. Your copies were kept.");
  // Deletions travel too, for things that are not here. Then an even older file does not bring them back.
  const present = new Set(STORES.flatMap((s) => [...current[s], ...puts[s]].map((r) => `${s}:${r.id}`)));
  const visibleIds = new Set();
  for (const store of STORES) {
    for (const r of current[store]) if (tells(store, r, existing)) visibleIds.add(`${store}:${r.id}`);
    for (const r of puts[store]) if (shown.has(r)) visibleIds.add(`${store}:${r.id}`);
  }
  const still = (incoming.deleted ?? []).filter((d) => visibleIds.has(d.id)).length;
  puts.deleted = (incoming.deleted ?? []).filter((d) => !present.has(d.id) && (gone.get(d.id) ?? "") < d.deletedAt);
  if (still) notes.push(`${still === 1 ? "One thing that was" : `${still} things that were`} deleted where this file was made ${still === 1 ? "is" : "are"} still here, and ${still === 1 ? "stays" : "stay"}.`);
  return { puts, counts, notes, questions: { deleted: STORES.some((s) => counts[s].deleted) }, hasWrites: ALL.some((s) => puts[s].length) };
}
