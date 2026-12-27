// Files in and out. Everything read here is untrusted: it is checked field by field and rebuilt.

import { FORMATS, KINDS, OUTCOMES, STATUS, UNITS, isPosition } from "./model.js";

export const FORMAT = "codex-phone", VERSION = 1;
export const STORES = ["titles", "sessions", "journal", "worlds"];

export const exportDocument = (records, now) => ({
  format: FORMAT, version: VERSION, exportedAt: now.toISOString(),
  ...Object.fromEntries(STORES.map((s) => [s, records[s]])),
});

export function readFile(text) {
  let file;
  try { file = JSON.parse(text); } catch { throw new Error("This is not a Codex file, or it was cut short."); }
  if (file?.format === "codex-world") return readWorld(file);
  if (file?.format !== FORMAT) throw new Error("This is not a Codex file.");
  if (file.version !== VERSION) throw new Error("This file comes from a newer version of the app. Update the app first.");
  const out = {};
  for (const store of STORES) {
    if (!Array.isArray(file[store])) damaged(`its ${store} are missing`);
    out[store] = file[store].map((r, i) => {
      try { return CLEAN[store](object(r)); } catch (problem) { return damaged(`${store}, item ${i + 1}: ${problem.message}`); }
    });
    if (new Set(out[store].map((r) => r.id)).size !== out[store].length) damaged(`${store} repeats a record`);
  }
  linked(out);
  return out;
}

const damaged = (why) => { throw new Error(`This file is damaged, so nothing was imported (${why}).`); };
const need = (ok, what) => { if (!ok) throw new Error(`${what} is not right`); };

function linked(records) {
  const ids = new Set(records.titles.map((t) => t.id));
  for (const s of records.sessions) if (!ids.has(s.titleId)) damaged("a session belongs to no title");
  for (const e of [...records.journal, ...records.worlds]) if (e.titleId !== null && !ids.has(e.titleId)) damaged("a record belongs to no title");
}

const object = (r) => { need(r && typeof r === "object" && !Array.isArray(r), "a record"); return r; };
const text = (r, k, most = 1_000_000) => { const v = r[k] ?? ""; need(typeof v === "string" && v.length <= most, k); return v; };
const name = (r, k) => { const v = text(r, k, 500); need(v.trim(), k); return v; };
const time = (r, k, optional) => {
  if (optional && (r[k] ?? null) === null) return null;
  need(typeof r[k] === "string" && !Number.isNaN(Date.parse(r[k])), k);
  return new Date(r[k]).toISOString();  // One form, so that times can be compared as text.
};
const pick = (r, k, choices, optional) => { if (optional && (r[k] ?? null) === null) return null; need(Object.hasOwn(choices, r[k]), k); return r[k]; };
const flag = (r, k) => { need(typeof r[k] === "boolean", k); return r[k]; };
const position = (r, k) => {
  const p = object(r[k]);
  return Object.fromEntries(["volume", "chapter", "page"].map((u) => { const v = p[u] ?? null; need(v === null || isPosition(v), k); return [u, v]; }));
};
export function webLink(value) {
  const plain = value.trim();
  if (!plain) return "";
  const full = /^[a-z][a-z0-9+.-]*:/i.test(plain) ? plain : `https://${plain}`;
  let url;
  try { url = new URL(full); } catch { throw new Error("That link is not a web address."); }
  if (!["http:", "https:"].includes(url.protocol)) throw new Error("That link is not a web address.");
  return url.href;
}

const CLEAN = {
  titles: (r) => {
    const length = r.length ?? null, cover = text(r, "cover");
    need(length === null || isPosition(length), "length");
    need(!cover || /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(cover), "cover");
    return { id: name(r, "id"), title: name(r, "title"), author: text(r, "author", 500), format: pick(r, "format", FORMATS), status: pick(r, "status", STATUS),
      ongoing: flag(r, "ongoing"), unit: pick(r, "unit", UNITS), length, position: position(r, "position"), link: webLink(text(r, "link", 4000)), cover,
      createdAt: time(r, "createdAt"), startedAt: time(r, "startedAt", true), finishedAt: time(r, "finishedAt", true), updatedAt: time(r, "updatedAt") };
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
  // Kept as it came. Whatever shows a world must check it, as the desktop app does.
  worlds: (r) => ({ id: name(r, "id"), titleId: name(r, "titleId"), document: worldShape(object(r.document)), updatedAt: time(r, "updatedAt") }),
};

function worldShape(world) {
  need(world.format === "codex-world" && world.version === 1, "a world file");
  object(world.fiction); object(world.tables);
  need(Object.values(world.tables).every(Array.isArray), "a world file");
  return world;
}

// A story from the desktop app. Its ids are built from the story, so importing it again does not add it twice.
const JUMP = 20;  // Moving further than this at once was setting progress, not reading.
function readWorld(world) {
  try {
    worldShape(world);
    const { fiction, tables } = world, id = `desktop-${hash(`${fiction.title}\n${fiction.author}`)}`;
    const spot = (n) => { need(isPosition(n), "a chapter"); return { volume: null, chapter: n, page: null }; };
    const sessions = (tables.reading_sessions ?? []).map((r, i) => {
      const read = time(r, "read_at");
      return { id: `${id}-s${i + 1}`, titleId: id, unit: "chapter", from: spot(r.from_chapter), to: spot(r.to_chapter),
        ...((r.to_chapter - r.from_chapter > JUMP || r.to_chapter <= r.from_chapter) && { setup: true }), startedAt: read, endedAt: read, updatedAt: read };
    });
    const journal = (tables.notes ?? []).map((r) => {
      const made = time(r, "created_at");
      return { id: `${id}-n${r.id}`, titleId: id, kind: "thought", body: name({ body: r.body.slice(0, 500) }, "body") && r.body, position: spot(r.chapter), unit: "chapter",
        rating: null, outcome: null, createdAt: made, updatedAt: made };
    });
    const times = [...sessions, ...journal].map((r) => r.updatedAt).sort(), first = times[0] ?? "2000-01-01T00:00:00.000Z";
    const title = CLEAN.titles({ id, title: fiction.title, author: fiction.author, format: "serial", status: fiction.status, ongoing: fiction.status !== "completed", unit: "chapter",
      length: null, position: spot(fiction.current_chapter), link: fiction.source_url, cover: "", createdAt: first, startedAt: sessions[0]?.startedAt ?? null,
      finishedAt: fiction.status === "completed" ? times.at(-1) ?? first : null, updatedAt: times.at(-1) ?? first });
    // The world has no date of its own, so a different one always replaces the last.
    return { titles: [title], sessions, journal, worlds: [{ id: `${id}-world`, titleId: id, document: world, updatedAt: title.updatedAt, desktop: true }] };
  } catch (problem) { return damaged(problem.message); }
}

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

// What importing would do. The newer version of a record wins, and nothing is ever removed.
export function merge(current, incoming) {
  const puts = {}, counts = {};
  for (const store of STORES) {
    const mine = new Map(current[store].map((r) => [r.id, r]));
    puts[store] = [];
    counts[store] = { added: 0, updated: 0, kept: 0 };
    for (const { desktop, ...r } of incoming[store]) {
      const old = mine.get(r.id);
      const same = old && JSON.stringify(old) === JSON.stringify(r);
      const newer = old && !same && (r.updatedAt > old.updatedAt || desktop);
      if (!old || newer) puts[store].push(r);
      counts[store][!old ? "added" : newer ? "updated" : "kept"]++;
    }
  }
  return { puts, counts };
}
