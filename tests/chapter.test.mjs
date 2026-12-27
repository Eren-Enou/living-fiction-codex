import assert from "node:assert/strict";
import { test } from "node:test";
import { filterChapters, nextToProcess } from "../codex/web/static/chapter.js";

const chapters = [5, 4, 3, 2, 1].map((number) => ({ number }));
const states = { 1: "done", 2: "failed", 3: "waiting", 4: "review", 5: "waiting" };
const numbers = (filter) => filterChapters(chapters, states, { state: "all", from: "", to: "", ...filter }).map((c) => c.number);

test("the next chapter is the earliest unprocessed one", () => {
  const world = { chapters, processing: { chapters: states } };
  assert.equal(nextToProcess(world), 2);
  assert.equal(nextToProcess(world, 2), 3);
  assert.equal(nextToProcess({ chapters, processing: { chapters: {} } }), undefined);
});
test("filters by state and range together", () => {
  assert.deepEqual(numbers({ state: "waiting" }), [5, 3]);
  assert.deepEqual(numbers({ from: "2", to: "4" }), [4, 3, 2]);
  assert.deepEqual(numbers({ state: "waiting", to: "4" }), [3]);
  assert.deepEqual(numbers({ from: "0" }), [5, 4, 3, 2, 1]);
});
