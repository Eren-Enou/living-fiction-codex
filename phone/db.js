// Storage on this phone. A write either happens completely or not at all.

const NAME = "codex-phone", VERSION = 5;
let opening = null;
const PATIENCE = 2000, ASKS = 5;

function open() {
  opening ??= new Promise((resolve, reject) => {
    // Now and then a browser never answers, though it answers the next request at once. Without asking again the app stays blank.
    // Every answer counts: a slow one may be an upgrade at work, and later requests wait behind it.
    let got = false, asks = 0, timer = null;
    const ask = () => {
      if (++asks < ASKS) timer = setTimeout(ask, PATIENCE);
      const request = indexedDB.open(NAME, VERSION);
      request.onupgradeneeded = (event) => {
        // Add a numbered step for each new version. Never change an old one.
        if (event.oldVersion < 1) {
          for (const store of ["titles", "sessions", "journal", "worlds"]) request.result.createObjectStore(store, { keyPath: "id" });
          request.result.createObjectStore("meta", { keyPath: "id" });
        }
        if (event.oldVersion < 2) request.result.createObjectStore("knowledge", { keyPath: "id" });
        if (event.oldVersion < 3) for (const store of ["discussions", "batches"]) request.result.createObjectStore(store, { keyPath: "id" });
        if (event.oldVersion < 4) for (const store of ["presets", "deleted"]) request.result.createObjectStore(store, { keyPath: "id" });
        if (event.oldVersion < 5) request.result.createObjectStore("tastes", { keyPath: "id" });  // Tags and reasons are optional parts of a title and need no step.
      };
      request.onsuccess = () => {
        const db = request.result, forget = () => { opening = null; };
        clearTimeout(timer);
        if (got) { db.close(); return; }
        got = true;
        db.onclose = forget;
        db.onversionchange = () => { db.close(); forget(); };
        resolve(db);
      };
      const fail = (problem) => { clearTimeout(timer); if (!got) { opening = null; reject(problem); } };
      request.onerror = () => fail(request.error);
      request.onblocked = () => fail(new Error("Close other windows of this app and try again."));
    };
    ask();
  });
  return opening;
}

// iOS can cut the connection while the app is in the background. Then it is opened again, once.
async function run(stores, mode, work) {
  for (let attempt = 0; ; attempt++) {
    try {
      const db = await open();
      return await new Promise((resolve, reject) => {
        const tx = db.transaction(stores, mode, { durability: "strict" });
        const result = work(tx);
        tx.oncomplete = () => resolve(result());
        tx.onabort = () => reject(tx.error ?? new Error("Saving was interrupted."));
      });
    } catch (problem) {
      if (attempt || !["InvalidStateError", "UnknownError", "AbortError"].includes(problem?.name)) throw explain(problem);
      opening = null;
    }
  }
}

const explain = (problem) => (problem?.name === "QuotaExceededError"
  ? new Error("This phone is out of space, so nothing was saved. Free some space and try again.")
  : new Error(`Your data could not be reached. ${problem?.message ?? ""}`.trim()));

export const load = (stores) => run(stores, "readonly", (tx) => {
  const requests = stores.map((s) => tx.objectStore(s).getAll());
  return () => Object.fromEntries(stores.map((s, i) => [s, requests[i].result]));
});

export const loadOne = (store, id) => run([store], "readonly", (tx) => {
  const request = tx.objectStore(store).get(id);
  return () => request.result;
});

// puts: { store: [records] }, removals: { store: [ids] }. All of it is written, or none of it.
// A record that is written again is no longer deleted, so what remembers its deletion goes.
export const save = (puts, removals = {}) => {
  const stores = [...new Set([...Object.keys(puts), ...Object.keys(removals), "deleted"])];
  return run(stores, "readwrite", (tx) => {
    for (const [store, records] of Object.entries(puts)) if (!["meta", "deleted"].includes(store)) for (const r of records) tx.objectStore("deleted").delete(`${store}:${r.id}`);
    for (const [store, records] of Object.entries(puts)) for (const r of records) tx.objectStore(store).put(r);
    for (const [store, ids] of Object.entries(removals)) for (const id of ids) tx.objectStore(store).delete(id);
    return () => undefined;
  });
};
