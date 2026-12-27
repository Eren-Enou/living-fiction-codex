import assert from "node:assert/strict";
import { test } from "node:test";
import { select } from "../codex/web/static/library.js";

const shelf = [
  { title: "Beta", author: "Zoë Ames", status: "reading", last_read_at: "2026-01-01T00:00:00Z" },
  { title: "Alpha", author: "Nobody", status: "paused", last_read_at: null },
  { title: "Gamma", author: "Bo", status: "reading", last_read_at: "2026-03-01T00:00:00Z" },
];
const pick = (options) => select(shelf, { q: "", status: "all", sort: "recent", ...options }).map((f) => f.title);

test("sorts by last read, with unread stories last", () => assert.deepEqual(pick(), ["Gamma", "Beta", "Alpha"]));
test("sorts by title", () => assert.deepEqual(pick({ sort: "title" }), ["Alpha", "Beta", "Gamma"]));
test("filters by status", () => assert.deepEqual(pick({ status: "reading" }), ["Gamma", "Beta"]));
test("searches title and author together, ignoring accents", () => {
  assert.deepEqual(pick({ q: "zoe beta" }), ["Beta"]);
  assert.deepEqual(pick({ q: "nobody" }), ["Alpha"]);
  assert.deepEqual(pick({ q: "nothing" }), []);
});
