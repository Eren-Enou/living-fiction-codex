import assert from "node:assert/strict";
import { test } from "node:test";
import { choose } from "../codex/web/static/graph.js";

const entries = Array.from({ length: 100 }, (_, i) => ({ id: i + 1, name: `E${i + 1}` }));
const star = entries.slice(1, 90).map((e) => ({ subject: 1, object: e.id }));

test("a small world is drawn whole, without entries that have no ties", () => {
  const { nodes, total } = choose(entries, star.slice(0, 5));
  assert.deepEqual([nodes.length, total], [6, 6]);
});
test("a large world is limited to the best connected, and says how many there are", () => {
  const { nodes, total } = choose(entries, star);
  assert.deepEqual([nodes.length, total, nodes[0].id], [40, 90, 1]);
});
test("focus keeps that entry and only its neighbours", () => {
  assert.deepEqual(choose(entries, star, 50).nodes.map((n) => n.id), [50, 1]);
});
