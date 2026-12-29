// What the app knows about reading. Pure functions over plain records: no storage, no screen.

export const FORMATS = {
  serial: { name: "Web serial", ongoing: true, unit: "chapter" },
  manga: { name: "Manga or comic", ongoing: true, unit: "chapter" },
  book: { name: "Book", ongoing: false, unit: "page" },
};
export const STATUS = { reading: "Reading", planned: "Planned", paused: "Paused", completed: "Completed", dropped: "Dropped" };
export const UNITS = { chapter: ["chapter", "chapters", "Ch."], volume: ["volume", "volumes", "Vol."], page: ["page", "pages", "p."] };
export const KINDS = { thought: "Thought", theory: "Theory", moment: "Moment", review: "Review" };
export const OUTCOMES = { open: "Open", right: "Right", wrong: "Wrong" };

const MOST = 1_000_000, SITTING = 45 * 60_000, DAY = 86_400_000;

export function newId() {
  if (crypto.randomUUID) return crypto.randomUUID();
  return [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, "0")).join("");
}

// "10", "10.5" and "10,5" are positions. Blank is null. Anything else is undefined.
export function readNumber(text) {
  const plain = String(text ?? "").trim().replace(",", ".");
  if (!plain) return null;
  if (!/^\d{1,7}(\.\d{1,2})?$/.test(plain) || Number(plain) > MOST) return undefined;
  return Number(plain);
}
export const isPosition = (n) => typeof n === "number" && n >= 0 && n <= MOST;

export const plural = (n, unit) => `${n.toLocaleString()} ${UNITS[unit][n === 1 ? 0 : 1]}`;

// "Vol. 3, Ch. 41"
export function place(position, unit) {
  const parts = ["volume", "chapter", "page"].filter((u) => isPosition(position?.[u]) && (position[u] > 0 || u === unit));
  return parts.map((u) => `${UNITS[u][2]} ${position[u].toLocaleString()}`).join(", ") || "Not started";
}

export const at = (title) => title.position[title.unit] ?? 0;
export const step = (title) => Math.floor(at(title)) + 1;
export const caughtUp = (title) => title.length !== null && at(title) >= title.length;
export const share = (title) => (title.length ? Math.min(1, at(title) / title.length) : null);

// How far along, in words. A serial is never "unfinished", only behind or caught up.
export function remaining(title) {
  if (title.length === null) return "";
  const left = Math.max(0, Math.ceil(title.length - at(title)));
  if (title.ongoing) return left ? `${plural(left, title.unit)} behind` : "Caught up";
  return left ? `${plural(left, title.unit)} left` : "At the end";
}

export function newTitle(fields, now) {
  const id = newId(), stamp = now.toISOString();
  return { id, title: "", author: "", format: "serial", status: "reading", ongoing: true, unit: "chapter", length: null,
    position: { volume: null, chapter: null, page: null }, link: "", cover: "", createdAt: stamp, startedAt: null, finishedAt: null,
    ...fields, updatedAt: stamp };
}

// The title and session after reading to `to`. Repeated steps in one sitting extend one session.
// Moving back corrects the position. It is not reading, so it shortens or removes the sitting it corrects.
export function advance(title, to, sessions, now) {
  const position = { ...title.position, ...to }, stamp = now.toISOString();
  const from = at(title), reached = position[title.unit] ?? 0;
  const next = { ...title, position, updatedAt: stamp };
  const mine = sessions.filter((s) => s.titleId === title.id && s.unit === title.unit && !s.setup);
  const last = mine.sort((a, b) => a.endedAt.localeCompare(b.endedAt)).at(-1);
  const recent = last && now - new Date(last.endedAt) < SITTING && now >= new Date(last.endedAt) && last.to[title.unit] === from;
  if (reached > from) {
    if (["planned", "paused", "dropped"].includes(title.status)) { next.status = "reading"; if (title.reasons) next.reasons = settle(title, "reading"); }
    next.startedAt ??= stamp;
    const session = recent ? { ...last, to: position, endedAt: stamp, updatedAt: stamp }
      : { id: newId(), titleId: title.id, unit: title.unit, from: title.position, to: position, startedAt: stamp, endedAt: stamp, updatedAt: stamp };
    return { title: next, session, removed: null };
  }
  if (reached < from && recent) {
    if (reached <= (last.from[title.unit] ?? 0)) return { title: next, session: null, removed: last.id };
    return { title: next, session: { ...last, to: position, updatedAt: stamp }, removed: null };
  }
  return { title: next, session: null, removed: null };
}

// Why a story was paused says nothing about the next pause. The old reason is kept, as one from the past.
const settle = (title, status) => title.reasons.map((r) => (r.event === title.status && r.event !== status ? { ...r, past: true } : r));
// Undoing a change of status brings back the reasons it settled, and leaves alone what was written since.
export function unsettle(title, before) {
  const old = new Map((before.reasons ?? []).map((r) => [`${r.event} ${r.at}`, r]));
  return title.reasons ? { ...title, reasons: title.reasons.map((r) => { const b = old.get(`${r.event} ${r.at}`); return b && r.past && !b.past ? { ...r, past: undefined } : r; }).map(({ past, ...r }) => (past ? { ...r, past } : r)) } : title;
}

export function setStatus(title, status, now) {
  const stamp = now.toISOString();
  return { ...title, ...(title.reasons && { reasons: settle(title, status) }), status, updatedAt: stamp, finishedAt: status === "completed" ? title.finishedAt ?? stamp : null };
}

export const newEntry = (fields, now) => ({ id: newId(), titleId: null, kind: "thought", body: "", position: null, unit: null, rating: null, outcome: null,
  createdAt: now.toISOString(), ...fields, updatedAt: now.toISOString() });

// A web address, completed if needed. Anything a tap should not open is refused.
export function webLink(value) {
  const plain = value.trim();
  if (!plain) return "";
  if (plain.length > 3000) throw new Error("That link is too long.");
  const full = /^[a-z][a-z0-9+.-]*:/i.test(plain) ? plain : `https://${plain}`;
  let url;
  try { url = new URL(full); } catch { throw new Error("That link is not a web address."); }
  if (!["http:", "https:"].includes(url.protocol)) throw new Error("That link is not a web address.");
  return url.href;
}

// Looking things up

export const fold = (s) => s.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase();
export function matches(query, ...texts) {
  const all = fold(texts.join(" "));
  return fold(query).split(/\s+/).filter(Boolean).every((word) => all.includes(word));
}

// A note from the desktop may belong to a chapter the reader has not reached. It appears when they do.
export const reached = (entry, title) => !entry.id.startsWith("desktop-") || !entry.position || !title || (entry.position[entry.unit] ?? 0) <= (title.position[entry.unit] ?? 0);

export function lastRead(sessions) {
  const last = new Map();
  for (const s of sessions) if (!s.setup && s.endedAt > (last.get(s.titleId) ?? "")) last.set(s.titleId, s.endedAt);
  return last;
}

export const SORTS = { recent: "Recently read", title: "Title", added: "Newest", rating: "Your rating", length: "Length" };
// `rated` maps titles to ratings. What has no rating or length comes last. Chapters and pages cannot be compared, so lengths are grouped by unit.
export function arrange(titles, sessions, { query = "", status = "all", sort = "recent", rated = new Map() } = {}) {
  const last = lastRead(sessions), when = (t) => last.get(t.id) ?? t.createdAt;
  const byTitle = (a, b) => a.title.localeCompare(b.title, undefined, { numeric: true });
  return titles.filter((t) => (status === "all" || t.status === status) && matches(query, t.title, t.author, ...(t.tags ?? []).map((x) => x.name)))
    .sort(sort === "title" ? byTitle : sort === "rating" ? (a, b) => (rated.get(b.id) ?? 0) - (rated.get(a.id) ?? 0) || byTitle(a, b)
      : sort === "length" ? (a, b) => (a.length === null) - (b.length === null) || a.unit.localeCompare(b.unit) || a.length - b.length || byTitle(a, b) : sort === "added" ? (a, b) => b.createdAt.localeCompare(a.createdAt) || byTitle(a, b)
      : (a, b) => when(b).localeCompare(when(a)) || byTitle(a, b));
}

// History

// Days follow the reader's own clock, not UTC.
export function dayOf(time) {
  const d = new Date(time);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
export const amount = (s) => Math.max(0, Math.round(((s.to[s.unit] ?? 0) - (s.from[s.unit] ?? 0)) * 100) / 100);

// The last `days` days, oldest first, each with its sessions.
export function calendar(sessions, days, now) {
  const by = new Map();
  for (const s of sessions) if (!s.setup) { const d = dayOf(s.endedAt); by.set(d, [...(by.get(d) ?? []), s]); }
  return Array.from({ length: days }, (_, i) => {
    const day = dayOf(new Date(now.getFullYear(), now.getMonth(), now.getDate() - (days - 1 - i), 12));
    return { day, sessions: by.get(day) ?? [] };
  });
}

// { chapter: 12, page: 80 }: different units are never added together.
export function totals(sessions) {
  const sum = {};
  for (const s of sessions) if (!s.setup) sum[s.unit] = Math.round(((sum[s.unit] ?? 0) + amount(s)) * 100) / 100;
  return sum;
}

const MARKS = { chapter: 100, page: 1000, volume: 10 };
export function milestones(titles, sessions) {
  const found = [], byId = new Map(titles.map((t) => [t.id, t]));
  for (const t of titles) {
    if (t.startedAt) found.push({ at: t.startedAt, titleId: t.id, text: `Started ${t.title}` });
    if (t.finishedAt) found.push({ at: t.finishedAt, titleId: t.id, text: `Finished ${t.title}` });
  }
  const reached = new Set();
  for (const s of [...sessions].sort((a, b) => a.endedAt.localeCompare(b.endedAt))) {
    const title = byId.get(s.titleId), mark = Math.floor((s.to[s.unit] ?? 0) / MARKS[s.unit]) * MARKS[s.unit];
    const key = `${s.titleId} ${s.unit} ${mark}`;
    if (!title || s.setup || !mark || mark <= (s.from[s.unit] ?? 0) || reached.has(key)) continue;
    reached.add(key);
    found.push({ at: s.endedAt, titleId: s.titleId, text: `Reached ${UNITS[s.unit][0]} ${mark.toLocaleString()} of ${title.title}` });
  }
  return found.sort((a, b) => b.at.localeCompare(a.at));
}

export function ago(time, now) {
  const days = Math.round((new Date(`${dayOf(now)}T12:00`) - new Date(`${dayOf(time)}T12:00`)) / DAY);
  if (days <= 0) return "today";
  if (days === 1) return "yesterday";
  if (days < 7) return `${days} days ago`;
  return new Date(time).toLocaleDateString(undefined, { day: "numeric", month: "short", ...(new Date(time).getFullYear() !== now.getFullYear() && { year: "numeric" }) });
}
