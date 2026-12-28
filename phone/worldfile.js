// Checks a story file from the desktop app, by the rules of its database (codex/schema*.sql, codex/portable.py).
// The file is refused as a whole or kept as a whole.

import { STATUS, isPosition, webLink } from "./model.js";
import { BASES, ENTRY_KINDS, MODES } from "./knowledge.js";

export class Damaged extends Error {}
const refuse = (why) => { throw new Damaged(why); };
const keys = (o) => Object.keys(o);

// "int" and "text" are required, "?" may be null or missing, "=" has a default and may be missing. A list is a choice.
const TABLES = {
  chapters: { number: "int", title: "text=", body: "text=", source_url: "text=", processed_at: "text?" },
  entities: { id: "int", kind: keys(ENTRY_KINDS), introduced_in: "int", same_as: "int?" },
  assertions: { id: "int", kind: ["name", "fact", "relationship", "identity"], subject_id: "int", predicate: "text=", value: "text=", object_id: "int?", known_from: "int",
    basis: keys(BASES), status: ["unverified", "verified"], origin: ["reader", "ai", "import"], source_note: "text=", created_at: "text=" },
  assertion_links: { source_id: "int", target_id: "int", mode: keys(MODES) },
  notes: { id: "int", entity_id: "int?", chapter: "int", body: "text", created_at: "text=" },
  checkpoints: { chapter: "int", since: "int=", recap: "text=", created_at: "text=" },
  reading_sessions: { from_chapter: "int", to_chapter: "int", read_at: "text=" },
  batches: { id: "int", chapter: "int", extractor: "text", origin: ["ai", "import"], format_version: "int", fingerprint: "text", created_at: "text=" },
  proposals: { id: "int", batch_id: "int", key: "text", kind: ["entity", "name", "fact", "relationship", "identity"], data: "text", state: ["pending", "accepted", "rejected", "reversed"], decided_at: "text?" },
  proposal_results: { proposal_id: "int", entity_id: "int?", assertion_id: "int?", snapshot: "text=" },
};
const DEFAULTED = new Set(["basis", "status", "origin", "state"]);
const UNIQUE = { chapters: ["number"], entities: ["id"], assertions: ["id"], assertion_links: ["source_id", "target_id"], notes: ["id"], checkpoints: ["chapter"], batches: ["id"], proposals: ["id"] };
const ALSO_UNIQUE = { batches: ["chapter", "fingerprint"], proposals: ["batch_id", "key"] };
const REFERS = { entities: { introduced_in: "chapters", same_as: "entities" }, assertions: { subject_id: "entities", object_id: "entities", known_from: "chapters" },
  assertion_links: { source_id: "assertions", target_id: "assertions" }, notes: { entity_id: "entities", chapter: "chapters" }, checkpoints: { chapter: "chapters" },
  batches: { chapter: "chapters" }, proposals: { batch_id: "batches" }, proposal_results: { proposal_id: "proposals", entity_id: "entities", assertion_id: "assertions" } };

// Messages name a kind of record, never its content or its chapter, which the reader may not have reached.
const RULES = {
  chapters: (r) => isPosition(r.number) && link(r.source_url),
  assertions: (r) => {
    const { basis = "narrative", status = "unverified", object_id = null, value = "", predicate = "" } = r, tie = r.kind === "relationship" || r.kind === "identity";
    return (status === "unverified" || basis === "narrative") && tie === (object_id !== null) && object_id !== r.subject_id && (tie || value !== "")
      && (r.kind !== "name" || (["primary", "alias"].includes(predicate) && basis === "narrative")) && (!["fact", "relationship"].includes(r.kind) || predicate !== "");
  },
  assertion_links: (r) => r.source_id !== r.target_id,
  notes: (r) => r.body !== "",
  checkpoints: (r) => (r.since ?? 1) >= 0 && (r.since ?? 1) <= r.chapter,
  reading_sessions: (r) => isPosition(r.from_chapter) && isPosition(r.to_chapter),
  proposals: (r) => { try { JSON.parse(r.data); return true; } catch { return false; } },
  proposal_results: (r) => (r.entity_id ?? null) === null !== ((r.assertion_id ?? null) === null),
};
const link = (value) => { try { return !value || (/^https?:\/\//i.test(value) && Boolean(webLink(value))); } catch { return false; } };
const plain = (r) => r !== null && typeof r === "object" && !Array.isArray(r);

function fits(value, type, column) {
  if (Array.isArray(type)) return value === undefined ? DEFAULTED.has(column) : type.includes(value);
  if (value === undefined) return type.endsWith("=") || type.endsWith("?");
  if (value === null) return type.endsWith("?");
  return type.startsWith("int") ? Number.isSafeInteger(value) : typeof value === "string";
}

export function checkWorld(world) {
  if (!plain(world) || world.format !== "codex-world") refuse("it is not a story file");
  if (world.version !== 1) refuse("it comes from a newer version of the desktop app");
  const { fiction, tables } = world;
  if (!plain(fiction) || !plain(tables)) refuse("parts of it are missing");
  if (typeof fiction.title !== "string" || !fiction.title.trim()) refuse("the title is missing");
  for (const k of ["author", "cover_url", "source_url"]) if (typeof (fiction[k] ?? "") !== "string") refuse("the story's details are not right");
  if (!Object.hasOwn(STATUS, fiction.status) || !Number.isInteger(fiction.current_chapter) || !isPosition(fiction.current_chapter)) refuse("the reading progress is not right");
  if (!link(fiction.cover_url) || !link(fiction.source_url)) refuse("a link in it is not a web address");

  const ids = {};
  for (const [name, rows] of Object.entries(tables)) {
    if (!Object.hasOwn(TABLES, name) || !Array.isArray(rows)) refuse("it holds something this app does not understand");
    const columns = TABLES[name], words = name.replaceAll("_", " ");
    for (const r of rows) {
      if (!plain(r) || keys(r).some((k) => !Object.hasOwn(columns, k))) refuse(`its ${words} hold something this app does not understand`);
      for (const [column, type] of Object.entries(columns)) if (!fits(r[column], type, column)) refuse(`its ${words} have a wrong “${column}”`);
      if (RULES[name] && !RULES[name](r)) refuse(`its ${words} hold a record that breaks the rules`);
    }
    for (const by of [UNIQUE[name], ALSO_UNIQUE[name]]) if (by && new Set(rows.map((r) => JSON.stringify(by.map((c) => r[c])))).size !== rows.length) refuse(`its ${words} hold the same record twice`);
    if (UNIQUE[name]?.length === 1) ids[name] = new Set(rows.map((r) => r[UNIQUE[name][0]]));
  }
  for (const [name, columns] of Object.entries(REFERS)) for (const r of tables[name] ?? []) for (const [column, to] of Object.entries(columns)) {
    if ((r[column] ?? null) !== null && !ids[to]?.has(r[column])) refuse(`its ${name.replaceAll("_", " ")} refer to something that is not in the file`);
  }
  // A duplicate of a duplicate, or of itself, would leave no entry to show.
  const kept = new Map((tables.entities ?? []).map((e) => [e.id, e.same_as ?? null]));
  for (const same of kept.values()) if (same !== null && kept.get(same) !== null) refuse("its entities are merged in a circle");
  return world;
}

// Phone records of one story, checked against each other and the desktop file they may add to.
export function checkAdded(added, world) {
  const tables = world?.tables ?? {}, entities = new Set((tables.entities ?? []).map((e) => e.id)), assertions = new Set((tables.assertions ?? []).map((a) => a.id));
  for (const r of added) if (r.type !== "merge") (r.type === "entity" ? entities : assertions).add(r.id);
  if (new Set(added.map((r) => r.unit)).size > 1 || (world && added.some((r) => r.unit !== "chapter"))) refuse("story records count in different units");
  for (const r of added) {
    if (r.type === "merge" && (!entities.has(r.gone_id) || !entities.has(r.kept_id) || r.gone_id === r.kept_id)) refuse("a merge refers to something that is not there");
    if (r.type !== "assertion") continue;
    if (r.checked && r.basis !== "narrative") refuse("a story record breaks the rules");
    if (!entities.has(r.subject_id) || (r.object_id !== null && !entities.has(r.object_id)) || r.links.some((l) => !assertions.has(l.target_id) || l.target_id === r.id)) refuse("a story record refers to something that is not there");
    if (!RULES.assertions(r)) refuse("a story record breaks the rules");
  }
}
