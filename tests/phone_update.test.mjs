// A new version must be offered whatever moment it arrives at.
import assert from "node:assert/strict";
import { test } from "node:test";
import { watchFor } from "../phone/about.js";

const worker = (state) => Object.assign(new EventTarget(), { state });
const becomes = (w, state) => { w.state = state; w.dispatchEvent(new Event("statechange")); };
const start = (t, parts, controlled = () => true) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const registration = Object.assign(new EventTarget(), { installing: null, waiting: null }, parts), offers = [];
  return { registration, offers, check: watchFor(registration, controlled, (w) => offers.push(w)) };
};

test("found while the app runs", (t) => {
  const { registration, offers } = start(t), w = worker("installing");
  registration.installing = w; registration.dispatchEvent(new Event("updatefound")); assert.equal(offers.length, 0);
  becomes(w, "installed"); registration.waiting = w; registration.installing = null; t.mock.timers.tick(20000);
  assert.deepEqual(offers, [w], "offered once");
});
test("being fetched, or complete, before the app listens", (t) => {
  const w = worker("installing"), a = start(t, { installing: w }); becomes(w, "installed"); assert.deepEqual(a.offers, [w]);
});
test("complete but not yet moved on, or already waiting", (t) => {
  const w = worker("installed"); assert.deepEqual(start(t, { installing: w }).offers, [w]);
  t.mock.timers.reset(); assert.deepEqual(start(t, { waiting: w }).offers, [w]);
});
test("complete without a word", (t) => {
  const { registration, offers } = start(t), w = worker("installed"); registration.waiting = w; assert.equal(offers.length, 0);
  t.mock.timers.tick(1000); assert.deepEqual(offers, [w]);
});
test("the first installation is no update", (t) => {
  const { offers } = start(t, { waiting: worker("installed") }, () => null); t.mock.timers.tick(20000); assert.equal(offers.length, 0);
});
