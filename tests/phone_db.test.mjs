// Browsers sometimes never answer a request to open storage. The app must not wait for that one for ever.
import assert from "node:assert/strict";
import { test } from "node:test";

const pause = () => new Promise((done) => setImmediate(done));
let copies = 0;
async function app(t) {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const asked = [], closed = [];
  globalThis.indexedDB = { open: () => { const request = {}; asked.push(request); return request; } };
  const answer = (n) => { const request = asked[n]; request.result = { close: () => closed.push(n), transaction: () => { const tx = { objectStore: () => ({ getAll: () => ({ result: [n] }) }) }; setImmediate(() => tx.oncomplete()); return tx; } }; request.onsuccess(); };
  return { asked, closed, answer, ...(await import(`../phone/db.js?${copies++}`)) };
}

test("a request to open storage that is never answered is asked again", async (t) => {
  const { asked, closed, answer, load } = await app(t);
  const loaded = load(["titles"]); await pause();
  assert.equal(asked.length, 1);
  t.mock.timers.tick(2000); assert.equal(asked.length, 2);
  answer(1); assert.deepEqual(await loaded, { titles: [1] });
  t.mock.timers.tick(20000); assert.equal(asked.length, 2, "nothing more is asked once it is open");
  answer(0); assert.deepEqual(closed, [0], "a late second connection would block the next upgrade");
  assert.deepEqual(await load(["titles"]), { titles: [1] });
});

test("a slow answer still counts, and asking ends", async (t) => {
  const { asked, closed, answer, load } = await app(t);
  const loaded = load(["titles"]); await pause();
  for (let i = 0; i < 20; i++) t.mock.timers.tick(2000);
  assert.equal(asked.length, 5);
  answer(0); assert.deepEqual([await loaded, closed], [{ titles: [0] }, []]);
});

test("a refusal is told at once and not asked again", async (t) => {
  const { asked, load } = await app(t);
  const loaded = load(["titles"]); await pause();
  asked[0].onblocked(); await assert.rejects(loaded, /Close other windows/);
  t.mock.timers.tick(20000); assert.equal(asked.length, 1);
});
