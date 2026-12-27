// Run through tests/test_browser.py, or directly: node --test tests/guard.test.mjs
import assert from "node:assert/strict";
import { test } from "node:test";
import { guarded } from "../codex/web/static/guard.js";

function setup() {
  const waiting = [], screen = { now: null, error: null };
  const guard = guarded({
    load: (request) => new Promise((resolve, reject) => waiting.push({ request, resolve, reject })),
    show: (answer) => { screen.now = answer.text; },
    clear: () => { screen.now = null; },
    fail: (problem) => { screen.error = problem.message; },
  });
  const answer = async (i, extra = {}) => {
    const { request: { fiction, chapter } } = waiting[i];
    waiting[i].resolve({ fiction_id: fiction, chapter: chapter ?? 12, text: `${fiction}@${chapter ?? "latest"}`, ...extra });
    await new Promise(setImmediate);
  };
  return { waiting, screen, guard, answer };
}

test("a late answer for a later chapter is dropped", async () => {
  const { screen, guard, answer } = setup();
  guard.open({ fiction: 1, chapter: 12 });
  guard.open({ fiction: 1, chapter: 5 });
  await answer(1);
  await answer(0);
  assert.equal(screen.now, "1@5");
});

test("a late answer from another world is dropped", async () => {
  const { screen, guard, answer } = setup();
  guard.open({ fiction: 1, chapter: 5 });
  guard.open({ fiction: 2, chapter: 5 });
  await answer(0);
  assert.equal(screen.now, null);
  await answer(1);
  assert.equal(screen.now, "2@5");
});

test("moving chapter or world clears the screen before the answer arrives", async () => {
  const { screen, guard, answer } = setup();
  guard.open({ fiction: 1 });
  await answer(0);
  assert.equal(screen.now, "1@latest");
  guard.open({ fiction: 1, chapter: 3 });
  assert.equal(screen.now, null);
  await answer(1);
  guard.open({ fiction: 2, chapter: 3 });
  assert.equal(screen.now, null);
});

test("reloading the same view does not blank it", async () => {
  const { screen, guard, answer } = setup();
  guard.open({ fiction: 1, chapter: 3 });
  await answer(0);
  guard.open({ fiction: 1, chapter: 3 });
  assert.equal(screen.now, "1@3");
});

test("an answer labelled with the wrong world or chapter is refused", async () => {
  for (const wrong of [{ fiction_id: 9 }, { chapter: 12 }]) {
    const { screen, guard, answer } = setup();
    guard.open({ fiction: 1, chapter: 3 });
    await answer(0, wrong);
    assert.equal(screen.now, null);
    assert.match(screen.error, /different chapter/);
  }
});

test("a cancelled request and a late failure change nothing", async () => {
  const { waiting, screen, guard, answer } = setup();
  guard.open({ fiction: 1, chapter: 3 });
  guard.cancel();
  await answer(0);
  assert.equal(screen.now, null);
  guard.open({ fiction: 1, chapter: 3 });
  guard.open({ fiction: 1, chapter: 4 });
  await answer(2);
  waiting[1].reject(new Error("late"));
  await new Promise(setImmediate);
  assert.deepEqual(screen, { now: "1@4", error: null });
});
