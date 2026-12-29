// What the reader knows of one story at one point. Pure.
//
// `look` is the only way out: it drops everything learned later before anything else sees the records, and
// builds the view from copies of what is left. It follows codex/gate.py and codex/knowledge.py on the
// desktop, and tests/test_phone_codex.py compares the two at every chapter.

import { fold } from "./model.js";

export const ENTRY_KINDS = { character: ["Character", "Characters"], faction: ["Group", "Groups"], location: ["Place", "Places"], term: ["Term", "Terms"],
  mystery: ["Mystery", "Mysteries"], event: ["Event", "Events"], item: ["Item", "Items"], power: ["Power", "Powers"], species: ["Species", "Species"] };
export const BASES = { narrative: "The story says", interpretation: "My reading", theory: "Theory" };
export const MODES = { changed: "Changed", corrected: "Was never true", conflicts: "Conflicts" };

// Everything recorded for one story: the desktop's file and what was added on the phone. Never show this.
// `journal` maps the desktop's note ids to the reader's own copies, which may have been edited or deleted.
export function gather(document, added, journal = () => undefined) {
  const t = document?.tables ?? {}, list = (name) => t[name] ?? [];
  const byAge = [...added].sort((a, b) => a.createdAt.localeCompare(b.createdAt) || (a.id < b.id ? -1 : 1));
  const mine = byAge.filter((r) => r.type === "assertion"), byId = (a, b) => a.id - b.id;
  // Entries the reader merged on the phone, on top of the desktop's. The records themselves stay as they are.
  const into = new Map(list("entities").filter((e) => (e.same_as ?? null) !== null).map((e) => [e.id, e.same_as])), merges = new Map();
  const end = (id) => { while (into.has(id)) id = into.get(id); return id; };
  for (const m of byAge) if (m.type === "merge" && end(m.gone_id) !== end(m.kept_id)) { merges.set(m.gone_id, m.id); into.set(end(m.gone_id), end(m.kept_id)); }
  const sameAs = (id) => (end(id) === id ? null : end(id));
  return {
    merges,
    chapters: list("chapters").map(({ number, title = "" }) => ({ number, title })).sort((a, b) => a.number - b.number),
    entities: [...list("entities").map((e) => ({ id: e.id, kind: e.kind, introduced_in: e.introduced_in, same_as: sameAs(e.id) })).sort(byId),
      ...byAge.filter((r) => r.type === "entity").map((e) => ({ id: e.id, kind: e.kind, introduced_in: e.introduced_in, same_as: sameAs(e.id), own: true }))],
    // In the order they were written down, which decides between records of the same chapter.
    assertions: [...list("assertions").map((a) => ({ id: a.id, kind: a.kind, subject_id: a.subject_id, predicate: a.predicate ?? "", value: a.value ?? "", object_id: a.object_id ?? null,
      known_from: a.known_from, basis: a.basis ?? "narrative", status: a.status ?? "unverified", source_note: a.source_note ?? "" })).sort(byId),
    ...mine.map((a) => ({ id: a.id, kind: a.kind, subject_id: a.subject_id, predicate: a.predicate, value: a.value, object_id: a.object_id, known_from: a.known_from, basis: a.basis,
      // What an assistant suggested stays unverified until the reader says they checked it.
      status: a.basis === "narrative" && (a.origin !== "ai" || a.checked) ? "verified" : "unverified", source_note: a.source_note ?? "", own: true, ai: a.origin === "ai" }))],
    links: [...list("assertion_links"), ...mine.flatMap((a) => a.links.map((l) => ({ source_id: a.id, ...l })))],
    notes: list("notes").map((n) => { const copy = journal(n.id); return copy === undefined ? n : copy && { ...n, ...copy }; }).filter(Boolean)
      .map((n) => ({ id: n.id, entity_id: n.entity_id ?? null, chapter: n.chapter, body: n.body })).sort((a, b) => a.chapter - b.chapter || a.id - b.id),
    checkpoints: list("checkpoints").map((c) => ({ chapter: c.chapter, since: c.since ?? 1, recap: c.recap ?? "" })).sort((a, b) => a.chapter - b.chapter),
  };
}

export function look(records, progress, at = progress) {
  if (!(at >= 0 && at <= progress)) throw new Error("You have not read that far yet.");
  return project(at, gate(records, at));
}

// Import summaries use the same boundary as the codex, including the entries a fact depends on.
export function visibleKnowledge(world, added, progress) {
  const view = gate(gather(world, added), progress);
  return new Set([...view.entities, ...view.assertions, ...view.duplicates].map((r) => r.id));
}

function gate(records, at) {
  const reached = (n) => n <= at, all = new Map(records.entities.map((e) => [e.id, e]));
  // An entry written down twice is met when the first of the two is.
  const met = new Map();
  for (const e of records.entities) {
    const kept = e.same_as === null ? e.id : e.same_as;
    if (reached(e.introduced_in) && all.has(kept)) met.set(kept, Math.min(met.get(kept) ?? Infinity, e.introduced_in));
  }
  const keptId = (id) => { const e = all.get(id); return e ? e.same_as ?? e.id : undefined; };
  const assertions = records.assertions.filter((a) => reached(a.known_from) && met.has(keptId(a.subject_id)) && (a.object_id === null || met.has(keptId(a.object_id))))
    .map((a) => ({ ...a, subject_id: keptId(a.subject_id), object_id: a.object_id === null ? null : keptId(a.object_id),
      predicate: a.kind === "name" && all.get(a.subject_id).same_as !== null ? "alias" : a.predicate }))
    .sort((a, b) => a.known_from - b.known_from);
  const seen = new Set(assertions.map((a) => a.id));
  return {
    entities: records.entities.filter((e) => e.same_as === null && met.has(e.id)).map((e) => ({ ...e, introduced_in: met.get(e.id) })),
    duplicates: records.entities.filter((e) => e.same_as !== null && reached(e.introduced_in) && met.has(e.same_as)).map((e) => ({ id: e.id, entry_id: e.same_as, merge: records.merges.get(e.id),
      name: records.assertions.filter((a) => a.kind === "name" && a.subject_id === e.id && reached(a.known_from)).at(-1)?.value ?? "" })),
    assertions,
    links: records.links.filter((l) => seen.has(l.source_id) && seen.has(l.target_id)),
    chapters: records.chapters.filter((c) => reached(c.number)).map((c) => ({ ...c })),
    notes: records.notes.filter((n) => reached(n.chapter) && (n.entity_id === null || met.has(keptId(n.entity_id))))
      .map((n) => ({ ...n, entity_id: n.entity_id === null ? null : keptId(n.entity_id) })),
    checkpoints: records.checkpoints.filter((c) => reached(c.chapter)).map((c) => ({ ...c })),
  };
}

// Everything below works on gated records only.

export const lower = (s) => s.toLowerCase();
const order = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

function project(chapter, { entities, assertions, links, chapters, notes, duplicates, checkpoints }) {
  applyLinks(entities, assertions, links);
  const root = mergeIdentities(entities, assertions), entries = new Map();
  // Roots first, so a merged entry takes its id and kind from the revealed identity.
  for (const e of [...entities].sort((a, b) => (root(a.id) !== a.id) - (root(b.id) !== b.id))) {
    const id = root(e.id);
    if (!entries.has(id)) entries.set(id, { id: e.id, kind: e.kind, introduced_in: e.introduced_in, own: Boolean(e.own), merged_ids: [], history: [] });
    const entry = entries.get(id);
    entry.introduced_in = Math.min(entry.introduced_in, e.introduced_in);
    if (e.id !== entry.id) entry.merged_ids.push(e.id);
  }
  // Each one's own name, which stays distinct after a merge: "The Heron is really Corin".
  const ownNames = new Map();
  for (const a of assertions) if (a.kind === "name" && a.predicate === "primary" && a.state === "current") ownNames.set(a.subject_id, a.value);
  for (const a of assertions) if (a.kind === "name" && !ownNames.has(a.subject_id)) ownNames.set(a.subject_id, a.value);

  for (const a of assertions) {
    a.subject = root(a.subject_id);
    a.object = a.object_id === null ? null : root(a.object_id);
    entries.get(a.subject).history.push(a);
    if (a.object !== null && a.object !== a.subject) entries.get(a.object).history.push(a);
  }
  for (const entry of entries.values()) {
    nameEntry(entry);
    const facts = entry.history.filter((a) => a.kind === "fact" && a.state === "current");
    entry.facts = facts.filter((a) => a.basis !== "theory");
    entry.resolved = entry.kind === "mystery" && facts.some((a) => a.basis === "narrative" && lower(a.predicate) === "resolution");
  }
  for (const n of notes) n.entry = n.entity_id === null ? null : root(n.entity_id);
  return {
    chapter, entries: [...entries.values()].sort((a, b) => order(lower(a.name), lower(b.name))), ownNames,
    relationships: assertions.filter((a) => a.kind === "relationship" && a.state === "current" && a.basis !== "theory" && a.object !== a.subject),
    theories: assertions.filter((a) => a.basis === "theory"), records: new Map(assertions.map((a) => [a.id, a])),
    chapters, notes, duplicates, checkpoints,
  };
}

function applyLinks(entities, assertions, links) {
  const byId = new Map(assertions.map((a) => [a.id, a])), introduced = new Map(entities.map((e) => [e.id, e.introduced_in]));
  const visibleFrom = (a) => Math.max(a.known_from, introduced.get(a.subject_id), introduced.get(a.object_id) ?? 0);
  for (const a of assertions) Object.assign(a, { state: "current", superseded_by: [], supersedes: [], conflicts_with: [] });
  for (const link of links) {
    const source = byId.get(link.source_id), target = byId.get(link.target_id);
    if (link.mode === "conflicts") {
      source.conflicts_with.push(target.id);
      target.conflicts_with.push(source.id);
    } else if (canSupersede(source.basis, target.basis) && visibleFrom(target) <= visibleFrom(source)) {
      // Something learned after its replacement stands: nothing is out of date when first learned.
      source.supersedes.push(target.id);
      target.superseded_by.push(source.id);
      if (target.state !== "corrected") target.state = link.mode;  // "Never true" outranks "no longer true".
    }
  }
}

// Guesses and inferences never retire what the text itself says.
export const canSupersede = (newer, older) => newer === "narrative" || older !== "narrative";

function mergeIdentities(entities, assertions) {
  const parent = new Map(entities.map((e) => [e.id, e.id]));
  const find = (x) => { while (parent.get(x) !== x) x = parent.get(x); return x; };
  for (const a of assertions) {
    if (a.kind !== "identity" || a.basis !== "narrative" || a.state !== "current") continue;
    const subject = find(a.subject_id), target = find(a.object_id);
    if (subject !== target) parent.set(subject, target);
  }
  return find;
}

// The latest main name wins. Every other name the reader has met is an alias.
function nameEntry(entry) {
  const names = entry.history.filter((a) => a.kind === "name");
  const primary = names.filter((a) => a.predicate === "primary" && a.state === "current"), own = primary.filter((a) => a.subject_id === entry.id);
  entry.name = [own, primary, names].find((l) => l.length)?.at(-1).value ?? "Unnamed";
  entry.aliases = [...new Set(names.map((a) => a.value).filter((v) => v !== entry.name))];
}

// Screens and search take a view, so they cannot find what it does not hold.

export function findEntry(view, id) {
  const is = (x) => String(x) === String(id), kept = view.duplicates.find((d) => is(d.id))?.entry_id;
  return view.entries.find((e) => is(e.id) || e.merged_ids.some(is) || (kept !== undefined && (e.id === kept || e.merged_ids.includes(kept))));
}

// One line about an entry.
export function gist(entry) {
  return entry.facts.find((f) => f.predicate === "description") ?? entry.facts[0];
}

// A record in words.
export function sentence(view, a) {
  const name = (id) => view.entries.find((e) => e.id === id).name;
  if (a.kind === "identity") return `${view.ownNames.get(a.subject_id)} is really ${view.ownNames.get(a.object_id)}${a.value && `: ${a.value}`}`;
  if (a.kind === "relationship") return `${name(a.subject)} ${a.predicate} ${name(a.object)}${a.value && `: ${a.value}`}`;
  return a.value;
}

// Entries holding every word, best first, each with the records that matched.
export function search(view, query, limit = 30) {
  const words = fold(query).split(/\s+/).filter(Boolean), found = [];
  if (!words.length) return [];
  const names = new Map(view.entries.map((e) => [e.id, e.name])), notes = new Map();
  for (const n of view.notes) if (n.entry !== null) notes.set(n.entry, [...(notes.get(n.entry) ?? []), { label: "note", text: n.body, chapter: n.chapter }]);
  const record = (a) => {
    const text = a.kind === "identity" ? `${view.ownNames.get(a.subject_id)} is really ${view.ownNames.get(a.object_id)}` : a.object !== null ? `${names.get(a.subject)} ${a.predicate} ${names.get(a.object)}` : a.value;
    return { label: a.object !== null ? a.kind : a.kind === "name" ? "name" : a.predicate, text: a.object !== null && a.value ? `${text}: ${a.value}` : text, chapter: a.known_from };
  };
  for (const entry of view.entries) {
    const records = [...entry.history.map(record), ...(notes.get(entry.id) ?? [])], folded = records.map((r) => fold(`${r.label} ${r.text}`)), title = fold(entry.name);
    const everything = [title, ...folded].join(" ");
    if (!words.every((w) => everything.includes(w))) continue;
    const called = fold([entry.name, ...entry.aliases].join(" "));
    found.push({ entry, title, rank: title.startsWith(words[0]) ? 0 : words.every((w) => called.includes(w)) ? 1 : 2,
      matches: records.filter((_, i) => words.some((w) => folded[i].includes(w))).slice(0, 4).map((r) => ({ ...r, text: excerpt(r.text, words) })) });
  }
  return found.sort((a, b) => a.rank - b.rank || order(a.title, b.title)).slice(0, limit).map(({ entry, matches }) => ({ entry, matches }));
}

function excerpt(text, words, width = 160) {
  if (text.length <= width) return text;
  const hits = words.map((w) => lower(text).indexOf(w)).filter((i) => i >= 0), start = Math.max(0, Math.min(...(hits.length ? hits : [0])) - Math.floor(width / 3)), end = start + width;
  return `${start ? "…" : ""}${text.slice(start, end).trim()}${end < text.length ? "…" : ""}`;
}

// "Previously on". A quarter of the story so far, but never a trivial or unreadable amount.
const WINDOW = { chapter: [3, 15], page: [30, 100], volume: [1, 3] }, PER_CHAPTER = 6, LISTED = 10, CAST = 8;
export function refresher(view, unit = "chapter") {
  const [least, most] = WINDOW[unit], since = Math.max(view.chapter - Math.min(Math.max(Math.floor(view.chapter / 4), least), most) + 1, 0);
  const recent = (a) => a.known_from >= since, weight = new Map();
  for (const e of view.entries) weight.set(e.id, e.history.reduce((n, a) => n + (a.basis === "theory" ? 0 : recent(a) ? 4 : 1), 0));
  const ranked = [...view.entries].sort((a, b) => weight.get(b.id) - weight.get(a.id) || order(lower(a.name), lower(b.name)));
  const developments = new Map(), seen = new Set();
  for (const entry of ranked) for (const a of entry.history) {
    if (seen.has(a.id) || a.basis === "theory" || !recent(a)) continue;
    seen.add(a.id);
    // A first name only announces an entry. Events are developments in themselves.
    if (a.kind === "name" && a.known_from === entry.introduced_in && entry.kind !== "event") continue;
    developments.set(a.known_from, [...(developments.get(a.known_from) ?? []), a]);
  }
  const turning = (a) => a.supersedes.length > 0 || a.kind === "identity", written = [...view.records.keys()], mysteries = ranked.filter((e) => e.kind === "mystery" && !e.resolved);
  return {
    since, characters: ranked.filter((e) => e.kind === "character").slice(0, CAST),
    developments: [...developments.keys()].sort((a, b) => b - a).map((n) => {
      const list = developments.get(n), kept = [...list].sort((a, b) => turning(b) - turning(a)).slice(0, PER_CHAPTER);
      return { chapter: n, more: list.length - kept.length, records: kept.sort((a, b) => written.indexOf(a.id) - written.indexOf(b.id)) };
    }),
    mysteries: mysteries.slice(0, LISTED), moreMysteries: Math.max(mysteries.length - LISTED, 0),
    theories: view.theories.filter((a) => a.state === "current").slice(-LISTED),
  };
}

// Writing things down on the phone.

// Finds who or what the reader means by a name, at the point they are writing about.
function named(then, now, name, where) {
  const wanted = fold(name.trim()), by = (view) => view.entries.find((e) => fold(e.name) === wanted) ?? view.entries.find((e) => e.aliases.some((a) => fold(a) === wanted));
  const found = by(then);
  if (!found && by(now)) throw new Error(`You do not know “${name.trim()}” yet at ${where}. Choose a later point.`);
  return found;
}

// The records to store for one thing written down. `ctx`: { records, progress, titleId, unit, where, newId, now }.
export function compose(input, { records, progress, titleId, unit, where, newId, now }) {
  const at = input.at, stamp = now.toISOString(), made = [];
  if (at === null || !(at >= 0 && at <= progress)) throw new Error("Choose a point you have already read to.");
  const then = look(records, progress, at), current = look(records, progress), place = where(at), base = { titleId, unit, createdAt: stamp, updatedAt: stamp };
  const assertion = (fields) => { const r = { id: newId(), type: "assertion", ...base, predicate: "", value: "", object_id: null, known_from: at, basis: "narrative", links: [], ...fields }; made.push(r); return r; };
  const about = ({ id, name, kind }, what) => {
    if (id !== undefined) {
      const entry = findEntry(then, id);
      if (!entry) throw new Error(`You have not met ${findEntry(current, id)?.name ?? "this"} yet at ${place}. Choose a later point.`);
      return entry.id;
    }
    if (!name?.trim()) throw new Error(`Say ${what}.`);
    const known = named(then, current, name, place);
    if (known) return known.id;
    if (!Object.hasOwn(ENTRY_KINDS, kind)) throw new Error(`“${name.trim()}” is new. Choose what it is.`);
    const entity = { id: newId(), type: "entity", ...base, kind, introduced_in: at };
    made.push(entity);
    assertion({ kind: "name", subject_id: entity.id, predicate: "primary", value: name.trim() });
    return entity.id;
  };
  const subject_id = about(input.subject, "who or what this is about"), isNew = made.length > 0, value = input.value?.trim() ?? "", links = [];
  if (input.replaces) {
    const { target_id, mode } = input.replaces, target = then.records.get(target_id);
    if (!target || !Object.hasOwn(MODES, mode)) throw new Error(`That is not known yet at ${place}. Choose a later point.`);
    if (mode !== "conflicts" && !canSupersede(input.basis ?? "narrative", target.basis)) throw new Error("A guess cannot replace what the story says. Choose Conflicts instead.");
    links.push({ target_id, mode });
  }
  if (input.type === "fact") {
    if (value) assertion({ kind: "fact", subject_id, predicate: input.label?.trim() || (input.basis === "theory" ? "theory" : isNew ? "description" : "detail"), value, basis: input.basis ?? "narrative", links });
    else if (!isNew) throw new Error("Write what you learned.");
  } else if (input.type === "name") {
    if (!value) throw new Error("Write the other name.");
    assertion({ kind: "name", subject_id, predicate: input.main ? "primary" : "alias", value, links });
  } else if (input.type === "relationship" || input.type === "identity") {
    const object_id = about(input.object, "who or what it connects to"), label = input.label?.trim();
    if (object_id === subject_id) throw new Error("Those are already the same entry.");
    if (input.type === "relationship" && !label) throw new Error("Say how they are connected, such as “ally of”.");
    assertion({ kind: input.type, subject_id, object_id, predicate: input.type === "identity" ? "" : label, value, basis: input.basis ?? "narrative", links });
  } else throw new Error("Choose what to record.");
  return made;
}

// What has to go when a phone record is deleted, and what has to change so that nothing points at it.
export function withdraw(added, id) {
  const gone = new Set([id]), record = added.find((r) => r.id === id);
  if (record.type === "assertion" && record.kind === "name" && record.predicate === "primary") {
    const entity = added.find((r) => r.id === record.subject_id);
    if (entity && !added.some((r) => r.id !== id && r.kind === "name" && r.predicate === "primary" && r.subject_id === entity.id && r.known_from <= entity.introduced_in)) {
      throw new Error("An entry needs its first name. Delete the entry instead.");
    }
  }
  if (record.type === "entity") for (const r of added) if ([r.subject_id, r.object_id, r.gone_id, r.kept_id].includes(id)) gone.add(r.id);
  return { removed: added.filter((r) => gone.has(r.id)), changed: added.filter((r) => !gone.has(r.id) && r.links?.some((l) => gone.has(l.target_id))) };
}

// Correcting what was written down on the phone.

// Moves a record, or with an entry's id the meeting itself, to another point. Returns the changed records.
// `view` is what the reader knows now, so nothing said here can come from further ahead.
export function redate(added, view, id, at, progress, now) {
  if (at === null || !(at >= 0 && at <= progress)) throw new Error("Choose a point you have already read to.");
  const record = added.find((r) => r.id === id), stamp = now.toISOString(), changed = new Map(), move = (r, fields) => changed.set(r.id, { ...r, ...fields, updatedAt: stamp });
  const first = record.type === "assertion" && record.kind === "name" && record.predicate === "primary" && added.find((r) => r.id === record.subject_id && r.introduced_in === record.known_from);
  const entity = record.type === "entity" ? record : first;
  if (entity) {
    // What was learned at the meeting moves with it, and nothing can be known before it.
    move(entity, { introduced_in: at });
    for (const r of added) if (r.type === "assertion" && [r.subject_id, r.object_id].includes(entity.id) && ((r.subject_id === entity.id && r.known_from === entity.introduced_in) || r.known_from < at)) move(r, { known_from: at });
  } else {
    for (const end of [record.subject_id, record.object_id].filter((i) => i !== null)) {
      const entry = findEntry(view, end), names = entry?.history.filter((a) => a.kind === "name" && a.subject_id === end) ?? [], met = names.length ? Math.min(...names.map((a) => a.known_from)) : entry?.introduced_in;
      if (entry && at < met) throw new Error(`You had not met ${entry.name} yet at that point. Choose a later one, or move the meeting first.`);
    }
    move(record, { known_from: at });
  }
  const date = (i) => changed.get(i)?.known_from ?? view.records.get(i)?.known_from;
  for (const a of view.records.values()) for (const target of a.supersedes) {
    if ((changed.has(a.id) || changed.has(target)) && date(a.id) < date(target)) throw new Error("A record cannot come before the one it replaces. Move the other one first.");
  }
  return [...changed.values()].filter((r) => { const old = added.find((o) => o.id === r.id); return old.known_from !== r.known_from || old.introduced_in !== r.introduced_in; });
}

// The record that says two entries are one written down twice. Unlike a reveal, it holds at every point.
export function joining(view, goneId, keptId, { titleId, unit, newId, now }) {
  const gone = findEntry(view, goneId), kept = findEntry(view, keptId), stamp = now.toISOString();
  if (!gone || !kept) throw new Error("Choose something you have already met.");
  if (gone === kept) throw new Error("Those are already the same entry.");
  const ids = (e) => [e.id, ...e.merged_ids], between = (a) => a.kind === "identity" && ((a.subject === gone.id && a.object === kept.id) || (a.subject === kept.id && a.object === gone.id));
  if ([...view.records.values()].some(between) || ids(gone).some((i) => ids(kept).includes(i))) {
    throw new Error("You recorded that these two turn out to be the same. Merging would show that from the start. Delete that record first if it was a mistake.");
  }
  return { id: newId(), type: "merge", titleId, unit, gone_id: gone.id, kept_id: kept.id, createdAt: stamp, updatedAt: stamp };
}
