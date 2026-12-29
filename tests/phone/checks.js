// Uses the phone app the way a reader does: through its screens, in a frame the size of a phone.
const run = new URLSearchParams(location.search).get("run"), log = [];
const frame = Object.assign(document.createElement("iframe"), { width: 375, height: 667, style: "border:0" });
document.body.append(frame);
const win = () => frame.contentWindow, doc = () => frame.contentDocument;
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const check = (ok, what) => { if (!ok) throw new Error(what); log.push(what); };
async function until(find, what, tries = 200) {
  const told = [];
  for (let i = 0; i < tries; i++) { const now = doc()?.getElementById("toast")?.innerText; if (now && now !== told.at(-1)) told.push(now); try { const v = find(); if (v) return v; } catch { /* Still loading. */ } await pause(25); }
  throw new Error(`Never happened: ${what}. The screen says: ${(doc()?.querySelector("dialog[open]") ?? doc()?.body)?.innerText.slice(0, 400)} Messages: ${told.join(" | ")}`);
}
const named = (el) => (el.getAttribute("aria-label") ?? el.textContent).trim();
const pick = (selector, name) => {
  // An open panel covers the page, so only what is in it can be tapped.
  const seen = [...(doc().querySelector("dialog[open]") ?? doc()).querySelectorAll(selector)].filter((e) => e.getClientRects().length);
  return seen.find((e) => named(e) === name) ?? seen.find((e) => named(e).startsWith(name));
};
const tap = async (name) => (await until(() => pick("button, a, .button", name), `a button "${name}"`)).click();
const sees = (text) => until(() => doc().body.innerText.includes(text), `"${text}" on screen`);
const labelled = (name) => { const l = [...doc().querySelectorAll("dialog label")].find((e) => e.textContent.trim().startsWith(name)); return doc().getElementById(l.htmlFor) ?? l.querySelector("input"); };
const fill = async (name, value) => { const el = await until(() => labelled(name), `a field "${name}"`); el.value = value; el.dispatchEvent(new (win().Event)("input", { bubbles: true })); };
const closed = () => until(() => !doc().querySelector("dialog"), "the panel closing");
const go = (hash) => { win().location.hash = hash; };
// What the browser is doing about the offline copy, for when it does not come.
async function worker() {
  const soon = (p) => Promise.race([p, pause(2000).then(() => "no reply")]);
  const has = await soon(navigator.serviceWorker.getRegistration("/app/")), names = await soon(caches.keys());
  const files = Array.isArray(names) ? await Promise.all(names.map(async (n) => `${n}: ${await soon(caches.open(n).then((c) => c.keys()).then((k) => k.length))}`)) : names;
  return `Offline copy: ${typeof has === "string" ? has : has ? `installing ${has.installing?.state}, waiting ${has.waiting?.state}, active ${has.active?.state}` : "not registered"}; files ${files}; controlled ${Boolean(win()?.navigator?.serviceWorker?.controller)}`;
}
async function kept() {
  const from = performance.now();
  try { await until(() => win().navigator.serviceWorker.controller, "the app being kept for offline use", 4000); } catch (e) { throw new Error(`${e.message} ${await worker()}`); }
  log.push(`TIME offline copy ${Math.round(performance.now() - from)} ms`);
  if (performance.now() - from > 3000) log.push(`SLOW OFFLINE COPY: ${Math.round(performance.now() - from)} ms`);
}
async function leave() {
  frame.src = "about:blank"; await until(() => win().location.href === "about:blank" && !doc().querySelector("main"), "the old page leaving"); await pause(20);
}
async function load() {
  await leave();
  const from = performance.now();
  frame.src = "/app/"; await until(() => doc().querySelector(".tabs"), "the app opening", 1200);
  if (performance.now() - from > 3000) log.push(`SLOW START: ${Math.round(performance.now() - from)} ms`);
}
let copied = null, pasted = "";
const paste = async () => { await tap("Paste"); await until(() => doc().querySelector("dialog textarea").value.includes(pasted), "the text being pasted"); };
function clipboard(works = true) {
  Object.defineProperty(win().navigator, "clipboard", { configurable: true, value: { writeText: async (t) => { if (!works) throw new Error(); copied = t; }, readText: async () => pasted } });
  if (!works) win().document.execCommand = () => false;
}
const position = (n) => until(() => doc().querySelector(".position b")?.textContent === String(n), `position ${n}`);

async function choose(content) {
  win().HTMLInputElement.prototype.click = function () {
    const files = new (win().DataTransfer)(); files.items.add(new (win().File)([content], "x.json")); this.files = files.files; this.dispatchEvent(new (win().Event)("change"));
  };
  go("#/settings");
  await tap("Import");
}
// Every text in the test world names the chapter it is learned in.
function noFuture(limit, where) {
  const text = doc().documentElement.outerHTML + [...doc().querySelectorAll("input:not([type=search]), textarea")].map((e) => e.value).join();
  for (const [, chapter] of text.matchAll(/zq(\d+)z/g)) if (Number(chapter) > limit) { const spot = text.indexOf(`zq${chapter}z`); throw new Error(`${where} shows chapter ${chapter} at ${limit}, with "${doc().querySelector(".point")?.textContent}" on the page: ${text.slice(Math.max(0, spot - 300), spot + 60)}`); }
}

function fits(d, where) {
  const over = d.scrollWidth > d.clientWidth && [...d.querySelectorAll("*")].filter((e) => e.getBoundingClientRect().right > d.getBoundingClientRect().right + 1 && !e.parentElement.closest(".chips")).map((e) => `${e.tagName}.${e.className} ${Math.round(e.getBoundingClientRect().width)}`).slice(0, 6);
  check(!over, `${where}: the panel fits (${d.scrollWidth} in ${d.clientWidth}: ${over})`);
}
function layout(where) {
  for (const el of doc().querySelectorAll("button")) if (win().getComputedStyle(el).textAlign === "left" && el.firstElementChild?.getClientRects().length) {
    const inside = el.firstElementChild.getBoundingClientRect().left - el.getBoundingClientRect().left - parseFloat(win().getComputedStyle(el).paddingLeft);
    if (inside > 3) throw new Error(`${where}: "${named(el).slice(0, 40)}" is not at the left (${inside})`);
  }
  const root = doc().documentElement, wide = root.clientWidth;
  const over = root.scrollWidth > wide && [...doc().querySelectorAll("main *, nav *, header *")].filter((e) => e.getBoundingClientRect().right > wide + 1 && !e.closest(".chips")).map((e) => `${e.tagName}.${e.className} ${named(e).slice(0, 20)}`).slice(0, 4);
  check(!over, `${where}: nothing is wider than the screen (${root.scrollWidth}: ${over})`);
  for (const el of doc().querySelectorAll("button, select, input, textarea, .tabs a, a.round, a.button, .rows a")) {
    const box = el.getBoundingClientRect(), target = el.type === "checkbox" ? el.closest("label").getBoundingClientRect() : box;
    if (!box.width || el.classList.contains("sr")) continue;
    if (target.height < 43.9 || target.width < 40) throw new Error(`${where}: "${named(el) || el.type}" is ${target.width}x${target.height}`);
    if (!el.closest(".chips") && (box.left < -1 || box.right > wide + 1)) throw new Error(`${where}: "${named(el)}" leaves the screen`);
    if (/INPUT|SELECT|TEXTAREA/.test(el.tagName) && parseFloat(win().getComputedStyle(el).fontSize) < 16) throw new Error(`${where}: iOS would zoom into a field`);
  }
}

async function workspace() {
  const world = await (await fetch("/test/world.json")).text();
  await load(); clipboard();
  await choose(world); await sees("read to chapter 7"); await tap("Import"); await closed(); await position(7);
  const titlePage = win().location.hash;
  await tap("Discuss"); await sees("Talk with an assistant");
  return { titlePage, home: win().location.hash };
}

// A phone that holds data from an older version of the app.
async function older(version) {
  const at = "2026-12-27T10:00:00.000Z", p = (chapter) => ({ volume: null, chapter, page: null });
  const world = { format: "codex-world", version: 1, fiction: { title: "Old", author: "", cover_url: "", source_url: "", status: "reading", current_chapter: 3 }, tables: { chapters: [{ number: 1 }, { number: 9 }],
    entities: [{ id: 1, kind: "character", introduced_in: 1 }], assertions: [{ id: 1, kind: "name", subject_id: 1, predicate: "primary", value: "Orla", known_from: 1 }, { id: 2, kind: "fact", subject_id: 1, predicate: "x", value: "zq9z", known_from: 9 }] } };
  const old = { titles: [{ id: "desktop-1", title: "Old", author: "", format: "serial", status: "reading", ongoing: true, unit: "chapter", length: null, position: p(3), link: "", cover: "", createdAt: at, startedAt: at, finishedAt: null, updatedAt: at }],
    sessions: [{ id: "s", titleId: "desktop-1", unit: "chapter", from: p(1), to: p(3), startedAt: at, endedAt: at, updatedAt: at }],
    journal: [{ id: "j", titleId: "desktop-1", kind: "thought", body: "Kept thought", position: p(2), unit: "chapter", rating: null, outcome: null, createdAt: at, updatedAt: at }],
    worlds: [{ id: "desktop-1-world", titleId: "desktop-1", document: world, updatedAt: at }], meta: [{ id: "changed", value: at }] };
  if (version > 1) old.knowledge = [{ id: "k", titleId: "desktop-1", unit: "chapter", type: "assertion", createdAt: at, updatedAt: at, kind: "fact", subject_id: 1, object_id: null, predicate: "trade", value: "Mends nets", basis: "narrative", known_from: 2, links: [] }];
  if (version > 3) { Object.assign(old, { discussions: [], batches: [], presets: [{ id: "q", topic: "open", text: "A kept question", createdAt: at, updatedAt: at }], deleted: [{ id: "journal:gone", deletedAt: at }] }); old.journal.push({ id: "r", titleId: "desktop-1", kind: "review", body: "", position: p(3), unit: "chapter", rating: 4, outcome: null, createdAt: at, updatedAt: at }); }
  await new Promise((done, failed) => {
    const request = indexedDB.open("codex-phone", version);
    request.onupgradeneeded = () => { for (const [store, rows] of Object.entries(old)) { const s = request.result.createObjectStore(store, { keyPath: "id" }); rows.forEach((r) => s.put(r)); } };
    request.onsuccess = () => { request.result.close(); done(); }; request.onerror = failed;
  });
  await load(); await position(3); go("#/journal"); await sees("Kept thought"); go("#/history"); await sees("2 chapters");
  log.push("what the first version stored is all there");
  go("#/library"); await tap("Old"); await tap("Codex"); await sees("Orla"); if (version > 1) { await tap("All"); await tap("Orla"); await sees("Mends nets"); go(win().location.hash.replace("entry", "codex").split("/").slice(0, 3).join("/")); await tap("Overview"); } noFuture(3, "The codex");
  await tap("Record something"); await fill("Who or what?", "Orla"); await fill("What did you learn?", "Keeps bees"); await tap("Save"); await closed(); await load();
  go("#/library"); await tap("Old"); await tap("Codex"); await sees("Keeps bees");
  log.push("its story can be read and added to");
  await tap("Back"); await tap("Discuss"); await tap("Refresh my memory"); await sees("Copy"); await tap("Close"); await closed();
}
const runs = {
  async first() {
    await load();
    await sees("Keep your place");
    await tap("Add your first title");
    await fill("Title", "The Glass Orchard"); await fill("Last chapter finished", "10"); await fill("Latest chapter released", "40"); await fill("Link", "javascript:alert(1)");
    (await until(() => pick("dialog button[type=submit]", "Add"), "Add")).click();
    await sees("not a web address");
    await fill("Link", "example.com/glass");
    pick("dialog button[type=submit]", "Add").click();
    await closed(); await position(10);
    check(doc().querySelector(".lead a.button").href === "https://example.com/glass", "the link is made whole");
    go("#/"); await position(10);
    const button = await until(() => pick("button", "Finished chapter 11"), "the next chapter");
    button.click(); button.click();
    await position(12);
    log.push("two quick taps count twice");
    await tap("Undo"); await position(11);
    log.push("undo takes one back");
    await tap("Write");
    (await until(() => doc().querySelector("dialog textarea"), "the editor")).value = "The warden <b>knew</b>";
    doc().querySelector("dialog textarea").dispatchEvent(new (win().Event)("input", { bubbles: true }));
    // iOS closes the app with a sheet open.
    await load(); await tap("Write");
    await until(() => doc().querySelector("dialog textarea")?.value === "The warden <b>knew</b>", "the draft coming back");
    log.push("a draft survives a restart");
    await tap("Theory"); await tap("Save"); await closed();
    go("#/journal"); await sees("The warden <b>knew</b>"); await sees("Ch. 11");
    await tap("Write an entry"); await until(() => doc().querySelector("dialog textarea")?.value === "", "an empty editor"); await tap("Close"); await closed();
    await load(); await position(11);
    log.push("progress survives a reload");
    await kept();
    // Settings promises to work without a connection only once that is true.
    Object.defineProperty(win().navigator, "standalone", { configurable: true, value: true }); go("#/settings"); await sees("It works without a connection");
    go("#/"); await position(11); Object.defineProperty(win().navigator, "serviceWorker", { configurable: true, value: { controller: null } });
    go("#/settings"); await sees("Not yet ready to work without a connection"); await load();
    go("#/library"); await tap("Add a title"); await fill("Title", "A Remarkably Long Title About an Unremarkable Cartographer Whothoroughlymisunderstoodeverything"); await tap("Book"); await fill("Total pages", "300"); await fill("Last page finished", "120");
    pick("dialog button[type=submit]", "Add").click(); await closed(); await position(120);
  },
  async layout() {
    for (const [width, height] of [[320, 568], [375, 667], [430, 932]]) for (const theme of ["light", "dark"]) {
      localStorage.setItem("theme", theme);
      Object.assign(frame, { width, height });
      await load();
      check(doc().documentElement.dataset.theme === theme, `${theme} theme is applied`);
      const title = await until(() => doc().querySelector(".lead-top"), "a title").then((a) => a.getAttribute("href"));
      for (const hash of ["#/", "#/library", "#/journal", "#/history", "#/settings", "#/guide", title]) {
        go(hash); await until(() => doc().querySelector("main").children.length, hash); await pause(40);
        layout(`${width} ${theme} ${hash.slice(0, 9)}`);
      }
      go("#/");
      for (const name of ["Add a title", "Write", "Change position", "Recap", "Discuss"]) {
        await tap(name); await until(() => doc().querySelector("dialog[open]"), name); await pause(260);
        const d = doc().querySelector("dialog");
        fits(d, `${width} ${name}`);
        layout(`${width} ${theme} ${name}`);
        await tap("Close"); await closed();
      }
    }
    localStorage.removeItem("theme");
  },
  // iOS text sizes: the largest one the app follows.
  async bigtext() {
    await load(); Object.assign(frame, { width: 320, height: 568 }); const title = (await until(() => doc().querySelector(".lead-top"), "a title")).getAttribute("href");
    doc().documentElement.style.fontSize = "23px";
    for (const hash of ["#/", "#/library", "#/journal", "#/history", "#/settings", "#/guide", title, title.replace("title", "codex"), title.replace("title", "talk")]) { go(hash); await until(() => doc().querySelector("main").children.length, hash); await pause(80); layout(`large text ${hash.slice(0, 9)}`); }
    go("#/"); for (const name of ["Add a title", "Write", "Change position", "Recap", "Discuss"]) { await tap(name); await until(() => doc().querySelector("dialog[open]"), name); await pause(260); const d = doc().querySelector("dialog"); fits(d, `large text ${name}`); layout(`large text ${name}`); await tap("Close"); await closed(); }
  },
  // Someone new: the guide, the demo, and a story hundreds of chapters in.
  async newcomer() {
    await load(); clipboard(); await sees("Keep your place"); await tap("How it works"); for (const part of ["Beside the place you read", "hundreds of chapters", "without spoilers", "assistant", "Import a file"]) await sees(part);
    await tap("Try a demo story"); await sees("made-up story"); await position(6);
    await tap("Codex"); await sees("Corin Vale"); await tap("All"); check(!doc().body.innerText.includes("Drowned Shrine"), "the demo keeps its secrets"); await tap("Back"); await position(6);
    for (const n of [7, 8]) { await tap(`Finished chapter ${n}`); await position(n); }
    await tap("Codex"); await tap("All"); await sees("Drowned Shrine"); log.push("and tells them as the reader goes on");
    go("#/history"); await sees("Record a chapter and your reading days"); go("#/journal"); await sees("gather here"); go("#/settings"); await sees("Nothing has changed since");
    log.push("the demo is not counted as reading");
    go("#/"); await sees("Demo"); await sees("2 suggestions to decide"); go("#/library"); await sees("All 0");
    let file; const make = win().URL.createObjectURL; win().URL.createObjectURL = (blob) => { file = blob; return make.call(win().URL, blob); };
    go("#/settings"); (await until(() => pick("main button", "Export"), "Export")).click(); await sees("can be read back"); await tap("Save as a file"); await until(() => file, "a file"); check(!(await file.text()).includes("demo"), "nor is it in an exported file"); await tap("Close"); await closed();
    go("#/library"); await tap("Add a title"); await fill("Title", "Nine Hundred Steps"); await fill("Last chapter finished", "412"); await fill("Link", "example.com/steps"); pick("dialog button[type=submit]", "Add").click(); await closed(); await position(412);
    go("#/history"); await sees("Record a chapter and your reading days"); log.push("earlier chapters are not counted as reading today");
    go("#/"); await position(412); check(doc().querySelector(".lead a[target]").href === "https://example.com/steps", "the reader's own story leads, with a link to go on reading");
    await tap("Add a title"); await fill("Title", "nine hundred steps"); await sees("You already have Nine Hundred Steps"); await tap("Close"); await closed();
    await tap("Recap"); await sees("have not written anything down"); await tap("Close"); await closed();
    await tap("Write"); (await until(() => doc().querySelector("dialog textarea"), "the editor")).value = "The stair counts back"; doc().querySelector("dialog textarea").dispatchEvent(new (win().Event)("input", { bubbles: true })); await tap("Save"); await closed(); await sees("The stair counts back");
    await tap("Recap"); await sees("What you wrote last"); await tap("Ask an assistant"); await until(() => labelled("Your question"), "the panel for asking"); await fill("Your question", "Who is climbing?"); await tap("Keep this question"); await sees("offered for every story"); await tap("Copy"); await sees("The text is copied");
    go("#/"); await sees("Waiting for you"); await sees("Who is climbing?");
    go("#/title/demo"); await sees("made-up story"); await tap("Discuss"); await sees("Questions you kept"); await tap("Who is climbing?"); await until(() => doc().querySelector("dialog textarea")?.value === "Who is climbing?", "the kept question"); await tap("Forget this question"); await tap("Close"); await closed(); await until(() => !doc().body.innerText.includes("Questions you kept"), "it being forgotten");
    go("#/settings"); await tap("Remove the demo story"); await sees("demo is gone"); go("#/library"); await sees("Nine Hundred Steps"); check(!doc().body.innerText.includes("Lantern Road"), "the demo can be removed");
    await load(); go("#/settings"); await sees("Version 1.1.0-preview"); await sees("Try a demo story");
  },
  // Taking things back: an import that replaced something, a deletion, and a step further than was read.
  async recovery() {
    await load(); await tap("Add your first title"); await fill("Title", "Two Copies"); await fill("Last chapter finished", "5"); pick("dialog button[type=submit]", "Add").click(); await closed(); await position(5);
    await tap("Write"); (await until(() => doc().querySelector("dialog textarea"), "the editor")).value = "words from here"; doc().querySelector("dialog textarea").dispatchEvent(new (win().Event)("input", { bubbles: true })); await tap("Save"); await closed(); await sees("words from here");
    let blob; const make = win().URL.createObjectURL; win().URL.createObjectURL = (b) => { blob = b; return make.call(win().URL, b); };
    go("#/settings"); (await until(() => pick("main button", "Export"), "Export")).click(); await tap("Save as a file"); await until(() => blob, "a file"); await tap("Close"); await closed();
    const text = await blob.text(), changed = (change) => { const f = JSON.parse(text); change(f); return JSON.stringify(f); };
    await choose(changed((f) => { f.journal[0].body = "older words"; f.journal[0].updatedAt = "2020-01-01T00:00:00.000Z"; })); await sees("1 older than yours, not used"); check(!pick("button", "Import"), "an older version replaces nothing"); await tap("Close"); await closed();
    const later = "2099-01-01T00:00:00.000Z", once = new Date(Date.now() - 60000).toISOString(), newer = changed((f) => { f.journal[0].body = "words from elsewhere"; f.journal[0].updatedAt = later; f.discussions.push({ id: "d5", titleId: f.titles[0].id, unit: "chapter", at: 5, kind: "exchange", topic: "open", question: "Asked at five?", body: "", entry_id: null, parent: null, createdAt: once, updatedAt: once }, { id: "d9", titleId: f.titles[0].id, unit: "chapter", at: 9, kind: "exchange", topic: "open", question: "Asked at nine?", body: "", entry_id: null, parent: null, createdAt: once, updatedAt: once }); });
    const laterNote = changed((f) => { f.journal.push({ ...f.journal[0], id: "desktop-later", position: { chapter: 9 }, body: "Hidden note" }); });
    const marker = changed((f) => { f.deleted.push({ id: "tastes:cosy", deletedAt: later }); });
    for (const only of [laterNote, marker]) {
      await choose(only);
      const button = await until(() => pick("dialog button[type=submit]", "Import"), "an import without visible counts");
      check(button.textContent === "Import" && !doc().body.innerText.includes("Hidden note"), "no later note or count is shown");
      button.click(); await closed(); await sees("Imported.");
      await tap("Undo");
      await choose(only);
      (await until(() => pick("dialog button[type=submit]", "Import"), "the import becoming available again")).click();
      await closed(); await sees("Imported.");
      await choose(only); await sees("Everything in this file is already here"); await tap("Close"); await closed();
    }
    await choose(newer); await sees("1 newer than yours, replacing them"); await tap("Import 2"); await closed(); go("#/journal"); await sees("words from elsewhere"); await tap("Undo"); await sees("words from here"); check(!doc().body.innerText.includes("elsewhere"), "undoing an import brings back what it replaced");
    await choose(text); await sees("Everything in this file is already here"); await tap("Close"); await closed(); log.push("and leaves no other trace");
    await choose(newer); await tap("Import 2"); await closed(); go("#/"); await sees("Asked at five?"); check(!doc().body.innerText.includes("Asked at nine?"), "what was asked further on is not mentioned");
    await tap("Change position"); (await until(() => doc().querySelector("dialog input"), "the position")).value = "4"; await tap("Save"); await closed(); await position(4); await until(() => !doc().body.innerText.includes("Asked at five?"), "it leaving with the step back"); await tap("Undo"); await position(5); await sees("Asked at five?");
    await tap("Two Copies"); await tap("Edit"); await tap("Delete this title"); await tap("Delete"); await until(() => win().location.hash === "#/library", "it being deleted"); await tap("Undo"); await sees("Two Copies");
    await choose(newer); await sees("Everything in this file is already here"); check(!doc().body.innerText.includes("deleted here"), "a deletion taken back is forgotten"); await tap("Close"); await closed();
    await load(); go("#/library"); await sees("Two Copies"); go("#/journal"); await sees("words from elsewhere");
    const again = win().URL.createObjectURL; blob = null; win().URL.createObjectURL = (b) => { blob = b; return again.call(win().URL, b); };
    go("#/settings"); (await until(() => pick("main button", "Export"), "Export")).click(); await tap("Save as a file"); await until(() => blob, "a file"); await tap("I have the file"); await closed();
    const restored = JSON.parse(await blob.text());
    check(restored.journal.some((e) => e.id === "desktop-later") && restored.deleted.length === 1 && restored.deleted[0].id === "tastes:cosy", "the later note and deletion marker survive export");
    await sees("Nothing has changed since"); await tap("Try a demo story"); await sees("made-up story"); await tap("Finished chapter 7"); await position(7); go("#/settings"); await sees("Nothing has changed since"); log.push("trying the demo asks for no new export");
  },
  // Storage that fails: nothing is half saved, and the reader is told.
  async trouble() {
    await load(); await tap("Add your first title"); await fill("Title", "Full Phone"); await fill("Last chapter finished", "5"); pick("dialog button[type=submit]", "Add").click(); await closed(); await position(5);
    let store, put; const full = (nth) => { let n = 0; store = win().IDBObjectStore.prototype; put = store.put; store.put = function (...a) { if (++n >= nth) { this.transaction.abort(); throw new (win().DOMException)("full", "QuotaExceededError"); } return put.apply(this, a); }; };
    for (const nth of [1, 2, 3]) { full(nth); await tap("Finished chapter 6"); await sees("out of space"); check(doc().querySelector(".position b").textContent === "5", `write ${nth} failing changes nothing on screen`); store.put = put; await load(); await position(5); }
    await tap("Write"); (await until(() => doc().querySelector("dialog textarea"), "the editor")).value = "Do not lose this"; doc().querySelector("dialog textarea").dispatchEvent(new (win().Event)("input", { bubbles: true })); full(1); await tap("Save"); await sees("out of space"); check(doc().querySelector("dialog textarea").value === "Do not lose this", "what was typed stays"); store.put = put; await tap("Save"); await closed(); await sees("Do not lose this");
    await tap("Finished chapter 6"); await position(6); await tap("Full Phone"); await tap("Edit"); await fill("Title", "Fuller Phone"); await tap("Save"); await closed(); await sees("Fuller Phone"); await tap("Undo"); await position(5); await sees("Fuller Phone"); log.push("undoing a chapter keeps an edit made after it");
    await new Promise((done) => { indexedDB.open("codex-phone").onsuccess = (e) => { const db = e.target.result, tx = db.transaction("titles", "readwrite"), all = tx.objectStore("titles").getAll(); all.onsuccess = () => tx.objectStore("titles").put({ ...all.result[0], position: null }); tx.oncomplete = () => { db.close(); done(); }; }; });
    await load(); await sees("could not be shown"); await tap("Open Settings"); (await until(() => pick("main button", "Export"), "Export")).click(); await sees("This file has a fault"); log.push("a fault in one screen leaves the others open");
  },
  // Years of reading. Times are for this computer, and the limits only catch something going badly wrong.
  async large() {
    const world = await (await fetch("/test/world.json")).json(); await load(); await choose(JSON.stringify(world)); await sees("read to chapter"); await tap("Import"); await closed();
    const last = world.fiction.current_chapter, id = decodeURIComponent(win().location.hash.split("/")[2]), stamp = (n) => new Date(Date.UTC(2020, 0, 1) + n * 3_600_000).toISOString(), p = (chapter) => ({ volume: null, chapter, page: null }), many = (n, make) => Array.from({ length: n }, (_, i) => make(i)), t = (i) => (i % 5 ? `t${i % 300}` : id), words = "The lamp went out and nobody asked why. ".repeat(12);
    const puts = { titles: many(300, (i) => ({ id: `t${i}`, title: `Story number ${i}`, author: "Someone", format: "serial", status: ["reading", "planned", "paused"][i % 10] ?? "completed", tags: ["Fantasy", "Mystery", "War", "Romance"].slice(i % 4).concat(`Tag ${i % 80}`, `Mood ${i % 25}`).map((name) => ({ kind: "genre", name })), ongoing: true, unit: "chapter", length: null, position: p(400), link: "", cover: "", createdAt: stamp(i), startedAt: null, finishedAt: null, updatedAt: stamp(i) })),
      sessions: many(20000, (i) => ({ id: `s${i}`, titleId: `t${i % 300}`, unit: "chapter", from: p(i % 300), to: p(i % 300 + 2), startedAt: stamp(i), endedAt: stamp(i), updatedAt: stamp(i) })),
      journal: many(5000, (i) => ({ id: `j${i}`, titleId: `t${i % 300}`, kind: i < 300 ? "review" : "thought", body: `${i} ${words}`, position: p(i % 400), unit: "chapter", rating: i < 300 ? i % 5 + 1 : null, outcome: null, createdAt: stamp(i), updatedAt: stamp(i) })),
      discussions: many(2000, (i) => ({ id: `d${i}`, titleId: t(i), unit: "chapter", at: i % Math.min(400, last), kind: "exchange", topic: "theories", question: `Question ${i}?`, body: words.repeat(6), entry_id: null, parent: null, createdAt: stamp(i), updatedAt: stamp(i) })) };
    await new Promise((done, failed) => { indexedDB.open("codex-phone").onsuccess = (e) => { const db = e.target.result, tx = db.transaction(Object.keys(puts), "readwrite"); for (const [s, rs] of Object.entries(puts)) for (const r of rs) tx.objectStore(s).put(r); tx.oncomplete = () => { db.close(); done(); }; tx.onerror = failed; }; });
    const time = async (what, work, most = 3000) => { const from = performance.now(); await work(); const ms = Math.round(performance.now() - from); log.push(`${what}: ${ms} ms`); if (ms > most) throw new Error(`${what} takes ${ms} ms`); }, main = (test) => until(() => test(doc().querySelector("main")), "a screen"), link = encodeURIComponent(id);
    await load(); await main((m) => m.querySelector(".lead"));  // The browser is still busy with the writes above.
    await time("Open the app", async () => { await load(); await main((m) => m.querySelector(".lead")); });
    await time("Finish a chapter", async () => { const n = doc().querySelector(".position b").textContent; pick("button", "Finished").click(); await until(() => doc().querySelector(".position b").textContent !== n, "the next chapter"); });
    for (const [what, hash, test] of [["Library", "#/library", (m) => m.querySelectorAll(".rows li").length > 300], ["Journal", "#/journal", (m) => m.querySelectorAll(".entry").length], ["History", "#/history", (m) => m.querySelector(".calendar")], ["What to read next", "#/discover", (m) => m.querySelector(".card")], ["Your taste", "#/taste", (m) => m.querySelectorAll(".record").length > 50], ["Title with a large codex", `#/title/${link}`, (m) => m.querySelector(".hero")], ["Codex, first time", `#/codex/${link}`, (m) => m.querySelector(".when")],
      ["One chapter back", null, (m) => m.querySelector(".when.past")], ["Discussions", `#/talk/${link}`, (m) => m.querySelector(".topics")]]) await time(what, async () => { if (hash) go(hash); else await tap("One chapter back"); await main(test); });
    await tap("Now"); await time("Panel for asking", async () => { await tap("Refresh my memory"); await until(() => doc().querySelector("dialog details textarea").value, "the text"); }); await tap("Close"); await closed();
    go("#/settings"); await time("Export and check", async () => { (await until(() => pick("main button", "Export"), "Export")).click(); await sees("can be read back"); }, 6000);
    let file; const make = win().URL.createObjectURL; win().URL.createObjectURL = (blob) => { file = blob; return make.call(win().URL, blob); }; await tap("Save as a file"); await until(() => file, "a file"); await tap("Close"); await closed(); log.push(`File: ${(file.size / 1e6).toFixed(1)} MB`);
    const text = await file.text(); await time("Compare the file with what is here", async () => { await choose(text); await sees("already here"); }, 6000); await tap("Close"); await closed();
    await new Promise((done) => { indexedDB.open("codex-phone").onsuccess = (e) => { const db = e.target.result, tx = db.transaction([...db.objectStoreNames], "readwrite"); for (const s of db.objectStoreNames) tx.objectStore(s).clear(); tx.oncomplete = () => { db.close(); done(); }; }; });
    await load(); await sees("Keep your place"); await choose(text); await sees("301 new"); await time("Restore everything", async () => { await tap("Import "); await closed(); }, 10000); go("#/library"); await sees("Story number 299");
  },
  async offline() {
    check(!(await fetch("/app/app.js", { signal: AbortSignal.timeout(5000) }).then((r) => r.ok, () => false)), "the server is out of reach");
    await load();
    log.push("the app opens without a connection, after the browser was killed");
    go("#/library"); await sees("The Glass Orchard"); await tap("The Glass Orchard"); await position(11); await sees("The warden");
    await tap("Finished chapter 12"); await position(12);
    await load(); go("#/library"); await sees("Ch. 12");
    log.push("progress is saved without a connection");
  },
  async moving() {
    await load(); go("#/settings");
    let saved;
    const make = win().URL.createObjectURL;
    win().URL.createObjectURL = (blob) => { saved = blob; return make.call(win().URL, blob); };
    (await until(() => pick("main button", "Export"), "Export")).click();
    await tap("Save as a file"); await until(() => saved, "a file"); await tap("I have the file"); await closed();
    await sees("Nothing has changed since");
    const text = await saved.text(), before = JSON.parse(text);
    check(before.titles.length === 2 && before.journal.length === 1 && before.sessions.length === 1, "the file holds everything");
    go("#/library"); await tap("The Glass Orchard"); await tap("Edit"); await tap("Delete this title"); await tap("Delete");
    await until(() => win().location.hash === "#/library" && !doc().querySelector(".rows").textContent.includes("Glass"), "the title going away");
    await choose(text.slice(0, -20)); await sees("cut short");
    await choose(text); await sees("what you deleted here: 1 title, 1 reading session, 1 journal entry"); check(!pick("button", "Import"), "what was deleted does not come back unasked");
    await tap("Bring back"); await sees("Titles: 1 new, 1 already here"); await tap("Import 3"); await closed();
    await tap("Undo"); go("#/library"); await until(() => doc().querySelector(".rows") && !doc().querySelector(".rows").textContent.includes("Glass"), "the import being undone");
    await choose(text); await tap("Bring back"); await tap("Import 3"); await closed();
    go("#/library"); await sees("The Glass Orchard");
    await choose(text); await sees("Everything in this file is already here"); await tap("Close"); await closed();
    log.push("a deleted title comes back whole from the file, once");
  },
  async codex() {
    const world = await (await fetch("/test/world.json")).text();
    await load();
    await choose(world); await sees("read to chapter 7"); noFuture(7, "The import panel");
    await tap("Import"); await closed(); await position(7); noFuture(7, "The title page");
    go("#/journal"); await until(() => doc().querySelector(".entries"), "the journal"); noFuture(7, "The journal");
    go("#/library"); await tap("The Lantern Road"); await tap("Codex");
    await until(() => doc().querySelector(".point")?.textContent.startsWith("Now, Ch. 7"), "the codex at the reader's place");
    const home = win().location.hash;
    let pages = 0;
    for (let n = 7; n >= 0; n--) {
      const there = () => doc().querySelector(".point").textContent.includes(n ? `Ch. ${n}` : "Before the start");
      await until(there, `chapter ${n}`);
      noFuture(n, "The overview");
      if (doc().querySelector(".chips")) {
        for (const chip of [...doc().querySelectorAll(".chips button")].map((b) => b.textContent)) { pick(".chips button", chip).click(); noFuture(n, chip); pages++; }
        const search = doc().querySelector("input[type=search]");
        for (const q of ["zq", "corin", "is really", "prince", "zq8z", "zq12z"]) { search.value = q; search.dispatchEvent(new (win().Event)("input")); noFuture(n, `Searching ${q}`); }
        if (!doc().querySelector(".none")) throw new Error("A search for a later chapter finds something");
        search.value = ""; search.dispatchEvent(new (win().Event)("input"));
        pick(".chips button", "All").click();
        for (const href of [...doc().querySelectorAll(".rows a")].map((a) => a.getAttribute("href"))) {
          go(href); await until(() => doc().querySelector("main h1") && there(), href); noFuture(n, href); pages++;
          for (const record of [...doc().querySelectorAll(".record")].slice(0, 3)) { record.click(); await until(() => doc().querySelector("dialog"), "details"); noFuture(n, `Details on ${href}`); await tap("Close"); await closed(); }
        }
        go(home); await until(() => doc().querySelector("input[type=search]") && there(), "the overview");
      }
      await tap("Record something"); await until(() => doc().querySelector("dialog datalist"), "the panel"); noFuture(n, "The panel for writing"); await tap("Close"); await closed();
      if (n) await tap("One chapter back");
    }
    check(pages > 60, `${pages} pages show nothing from a later chapter`);
    await tap("Now"); await until(() => doc().querySelector(".point").textContent.startsWith("Now"), "now");

    await tap("Record something");
    await fill("Who or what?", "Sable Quay"); await fill("What did you learn?", "Where the lamps are made"); await tap("Save"); await sees("is new");
    await tap("Place"); await tap("Save"); await closed(); await sees("Sable Quay");
    await tap("Undo"); await until(() => !doc().querySelector("main").innerText.includes("Sable Quay"), "it being taken back");
    await tap("Record something"); await fill("Who or what?", "Sable Quay"); await fill("What did you learn?", "Where the lamps are made"); await tap("Place"); await tap("Save"); await closed(); await sees("Sable Quay");
    await tap("Record something"); await fill("Who or what?", "Sable Quay"); await tap("Connection"); await fill("Connected to", "Corin Vale zq1z"); await fill("How", "birthplace of"); await tap("Save"); await closed();
    await tap("All"); await tap("Sable Quay"); await sees("birthplace of"); await tap("Sable Quay birthplace of"); await tap("This changed"); await sees("What changed?"); await tap("Was never true"); await fill("How", "far from"); await tap("Save"); await closed();
    await sees("far from"); await until(() => doc().querySelector("details .old"), "the old record being kept"); await tap("One chapter back"); await sees("Nothing is known about this at Ch. 6");
    log.push("things can be written down, connected and corrected on the phone");

    for (const [width, height] of [[320, 568], [430, 932]]) for (const theme of ["light", "dark"]) {
      localStorage.setItem("theme", theme); Object.assign(frame, { width, height }); await load(); go(home); await until(() => doc().querySelector(".point"), "the codex"); layout(`${width} ${theme} codex`);
      pick(".chips button", "All").click(); const first = doc().querySelector(".rows a").getAttribute("href"); layout(`${width} ${theme} list`);
      doc().querySelector(".point").click(); await until(() => doc().querySelector("dialog[open]"), "looking back"); await pause(260); layout(`${width} ${theme} look back`); await tap("Close"); await closed();
      await tap("Record something"); await until(() => doc().querySelector("dialog[open]"), "the panel"); await tap("Connection"); await fill("Who or what?", "Someone new"); await fill("Connected to", "Someone else"); await pause(260); layout(`${width} ${theme} record`); await tap("Close"); await closed();
      go(first); await until(() => doc().querySelector("main h1"), "an entry"); layout(`${width} ${theme} entry`);
    }
    localStorage.removeItem("theme");

    await choose(world); await sees("nothing new"); await tap("Close"); await closed();
    await choose(world.replace('"current_chapter": 7', '"current_chapter": 12')); await sees("the file says 12"); noFuture(7, "The import panel"); (await until(() => pick("dialog button[type=submit]", "Import"), "Import")).click(); await closed(); await position(7);
    go(home); await tap("All"); await sees("Sable Quay");
    log.push("importing again keeps progress and what was written here");
    go("#/library"); await tap("Add a title"); await fill("Title", "Another story"); await fill("Last chapter finished", "12"); (await until(() => pick("dialog button[type=submit]", "Add"), "Add")).click(); await closed(); await position(12);
    await tap("Codex"); await sees("Nothing recorded yet"); noFuture(-1, "Another story"); check(!doc().body.innerText.includes("Sable"), "another story's codex holds nothing of this one");
    await kept();
  },
  async control() {
    const from = performance.now(); frame.src = "/test/control/index.html";
    await until(() => win().navigator.serviceWorker.controller, "a worker that is not the app's", 4000);
    log.push(`TIME control ${Math.round(performance.now() - from)} ms`);
  },
  async codexoffline() {
    await load(); go("#/library"); await tap("The Lantern Road"); await tap("Finished chapter 8"); await position(8);
    go("#/library"); await tap("The Lantern Road"); await tap("Codex"); await until(() => doc().querySelector(".point")?.textContent.startsWith("Now, Ch. 8"), "the codex moving on");
    noFuture(8, "The codex"); check(doc().documentElement.outerHTML.includes("zq8z"), "reading on opens the next chapter's knowledge, without a connection");
    const search = doc().querySelector("input[type=search]"); search.value = "sable"; search.dispatchEvent(new (win().Event)("input")); await sees("Sable Quay");
    log.push("search works without a connection");
  },
  async companion() {
    const { titlePage, home } = await workspace();

    // At every point, whatever is asked and included, the copied text stops there.
    for (let n = 7; n >= 0; n--) {
      await until(() => doc().querySelector(".point").textContent.includes(n ? `Ch. ${n}` : "Before the start"), `chapter ${n}`);
      for (const topic of ["Refresh my memory", "A character", "Relationships", "Theories", "What I just read"]) {
        await tap(topic); await until(() => doc().querySelector("dialog"), topic); noFuture(n, topic);
        for (const box of doc().querySelectorAll("dialog input[type=checkbox]")) if (!box.checked) box.click();
        noFuture(n, `${topic}, with everything`);
        const text = doc().querySelector("dialog details textarea").value;
        if (!text.includes(n ? `have not read past chapter ${n}.` : "have not read past the start")) throw new Error(`The prompt at ${n} does not say where to stop`);
        await tap("Close"); await closed();
      }
      await tap("Find things to record"); await until(() => doc().querySelector("dialog"), "the panel"); noFuture(n, "Asking for suggestions"); await tap("Close"); await closed();
      if (n) await tap("One chapter back");
    }
    log.push("no prompt holds a later chapter, at any point");
    await tap("Now"); await until(() => doc().querySelector(".point").textContent.startsWith("Now"), "now");

    // What was typed at one point is not offered further back.
    await tap("Theories"); await fill("Your question", "Is it about zq7z?"); await tap("Close"); await closed();
    await tap("One chapter back"); await tap("Theories"); noFuture(6, "The panel for asking"); check(doc().querySelector("dialog textarea").value === "", "a draft stays at its point"); await tap("Close"); await closed(); await tap("Now");
    await load(); go(home); await tap("Theories"); await until(() => doc().querySelector("dialog textarea")?.value === "Is it about zq7z?", "the draft coming back");
    clipboard(); await tap("Copy"); await sees("The text is copied");
    check(copied.includes("NO SPOILERS") && copied.includes("The Lantern Road") && copied.includes("Is it about zq7z?"), "the prompt is copied");
    noFuture(7, "The question"); const asked = win().location.hash;

    // iOS closes the app while the reader is with the assistant.
    await leave(); frame.src = "/app/"; await sees("Paste the answer");
    check(win().location.hash === asked, "the app opens where the reader left it"); clipboard();
    pasted = copied; await tap("Paste the answer"); await sees("Copy the assistant's answer instead"); await paste(); await tap("Save"); await sees("Copy the assistant's answer instead"); await tap("Close"); await closed();
    await load(); clipboard(); pasted = "It <b>could</b> be the lantern zq7z."; await tap("Paste by hand"); await until(() => doc().querySelector("dialog textarea").value === copied, "the pasted text coming back"); await fill("The answer", ""); await tap("Close"); await closed();
    await tap("Paste the answer"); await sees("It <b>could</b> be"); check(!doc().querySelector("dialog"), "one tap saves an answer");
    await tap("Undo"); await sees("Paste the answer"); await tap("Paste the answer"); await sees("It <b>could</b> be");
    await tap("Add thoughts"); await fill("Thoughts", "I doubt it zq7z"); await tap("Save"); await closed(); await sees("I doubt it");
    go(home); await sees("Saved"); await tap("One chapter back"); await until(() => doc().querySelector(".point").textContent.includes("Ch. 6"), "chapter 6"); noFuture(6, "The discussions"); check(![...doc().querySelectorAll("main h2")].some((x) => /Saved|Carry on/.test(x.textContent)), "a discussion is not there before it happened");
    go(asked); await sees("no such discussion at Ch. 6"); noFuture(6, "The discussion"); go(titlePage); await position(7); go(asked); await sees("I doubt it");
    await tap("Follow up"); await fill("Your question", "And the bridge?"); check(/^Going on about “The Lantern Road”. I have read up to chapter 7 and no further/.test(doc().querySelector("dialog details textarea").value) && !doc().querySelector("dialog details textarea").value.includes("I asked"), "in the same chat only the question goes along"); noFuture(7, "The follow-up"); await tap("New chat"); check(doc().querySelector("dialog details textarea").value.includes("I asked: Is it about zq7z?"), "a follow-up takes the discussion along"); await tap("Close"); await closed();

    await kept();
  },
  async suggestions() {
    const { titlePage, home } = await workspace();
    await tap("Something else"); await fill("Your question", "Why the lantern?"); await tap("Copy"); await sees("The text is copied"); const asked = win().location.hash;
    pasted = "Nobody can say yet."; await tap("Paste the answer"); await sees("Nobody can say yet");
    // From a summary to the codex, by way of the reader's decisions.
    go(home); await tap("Find things to record"); await tap("Copy"); await sees("Write a few words");
    await fill("Summary", "Wren met Tamsin, a smith, at the bridge."); await tap("Copy"); await sees("Paste the answer"); const waiting = win().location.hash;
    check(copied.includes("JSON SCHEMA") && copied.includes("Wren met Tamsin"), "the request is copied");
    const answer = (more) => JSON.stringify({ format: "codex-proposals", version: 1, fiction: "The Lantern Road", chapter: 7, entities: [{ key: "tamsin", kind: "character", name: "Tamsin", description: "A smith" }, { key: "ghost", kind: "character", name: "Pale Man", description: "Unsure" }],
      relationships: [{ from: "tamsin", label: "friend of", to: "Wren Ashdown zq1z", basis: "narrative", quote: "met at the bridge" }], facts: [{ entry: "Tamsin", label: "secret", text: "Knows the road", basis: "theory" }], ...more });
    pasted = answer({ facts: [{ entry: 99999, label: "x", text: "y", basis: "narrative" }] }); await tap("Paste the answer"); await sees("not known at this chapter"); await tap("Check it"); await sees("not known at this chapter");
    doc().querySelector("dialog textarea").value = ""; pasted = `Sure!\n\`\`\`json\n${answer()}\n\`\`\``; await paste(); await tap("Check it"); await closed(); await sees("Pale Man"); noFuture(7, "The suggestions");
    go(titlePage); await tap("Codex"); await tap("All"); check(!doc().querySelector("main").innerText.includes("Tamsin"), "suggestions are not in the codex before they are accepted");
    await load(); go(waiting); await tap("Reject Pale Man"); await until(() => !pick("button", "Reject Pale Man"), "it being rejected");
    await tap("Edit secret"); await fill("Text", "Knows the old road"); await tap("Save"); await closed(); await sees("old road");
    await tap("Add friend of"); await until(() => !pick("button", "Add Tamsin"), "the entry going along"); await tap("Add secret"); await sees("Everything here is decided");
    const codexPage = titlePage.replace("title", "codex"); go(codexPage); await tap("All"); await tap("Tamsin"); await sees("friend of"); await sees("Unverified");
    await tap("A smith"); await sees("Suggested by an assistant"); await tap("I checked this"); await closed(); await until(() => !pick(".record", "A smith").textContent.includes("Unverified"), "it being checked");
    go(waiting); await sees("Everything here is decided"); await tap("Take back"); await sees("You have checked or changed this"); log.push("suggestions become knowledge one by one, and stay unverified until checked");

    // Putting mistakes right.
    go(codexPage); await tap("All"); await tap("Tamsin"); await tap("Name and first meeting"); await fill("Learned at", "5"); await tap("Save"); await closed(); await sees("First met: Ch. 5");
    await tap("Record"); await tap("Other name"); await fill("Other name", "Tam"); await tap("Save"); await closed();
    go(codexPage); await until(() => doc().querySelector("input[type=search]"), "the codex"); await tap("Record something"); await fill("Who or what?", "Tamsinn"); await tap("Character"); await fill("What did you learn?", "Has a forge"); await tap("Save"); await closed();
    await tap("All"); await sees("Tamsinn"); await tap("Look for duplicates"); await sees("Tamsin and Tamsinn"); [...doc().querySelectorAll("dialog li")].find((l) => l.textContent.includes("Tamsinn")).querySelector("button").click(); await sees("Merge into"); await tap("Merge"); await closed();
    await until(() => doc().querySelectorAll(".rows a").length && [...doc().querySelectorAll(".rows strong")].filter((s) => s.textContent.startsWith("Tams")).length === 1, "one of them left"); await tap("Tams"); await sees("Has a forge"); await sees("A smith"); await sees("was merged into this");
    await tap("Separate"); await until(() => !doc().body.innerText.includes("was merged into this"), "them being apart"); await tap("Undo"); await sees("was merged into this");
    await tap("Discuss"); await until(() => labelled("About")?.value.startsWith("Tams"), "asking about this entry"); await tap("Close"); await closed();

    go(codexPage); await tap("Overview"); await tap("Send to the desktop app"); let file; const make = win().URL.createObjectURL; win().URL.createObjectURL = (blob) => { file = blob; return make.call(win().URL, blob); };
    await tap("Save as a file"); await until(() => file, "a file"); const sent = JSON.parse(await file.text()); check(sent.format === "codex-world" && JSON.stringify(sent).includes("Has a forge"), "the desktop gets what was written here"); await tap("Close"); await closed();
    go("#/library"); await tap("Add a title"); await fill("Title", "Another story"); await fill("Last chapter finished", "12"); (await until(() => pick("dialog button[type=submit]", "Add"), "Add")).click(); await closed(); await position(12);
    await tap("Discuss"); await sees("Talk with an assistant"); check(!/Tams|zq/.test(doc().querySelector("main").innerHTML), "another story shares nothing");
    for (const topic of ["Refresh my memory", "Find things to record"]) { await tap(topic); check(!/Tams|zq/.test([...doc().querySelectorAll("dialog textarea")].map((a) => a.value).join()), `nor does its text: ${topic}`); await tap("Close"); await closed(); }
    go(asked.replace(/talk\/[^/]+/, win().location.hash.slice(2))); await sees("no such discussion here");
    // Everything goes out and comes back.
    go("#/settings"); (await until(() => pick("main button", "Export"), "Export")).click(); file = null; win().URL.createObjectURL = (blob) => { file = blob; return make.call(win().URL, blob); }; await tap("Save as a file"); await until(() => file, "a file"); const whole = await file.text(); await tap("I have the file"); await closed();
    go(titlePage); await tap("Edit"); await tap("Delete this title"); await tap("Delete"); await until(() => win().location.hash === "#/library", "it being deleted");
    await choose(whole); await tap("Bring back"); await tap("Import "); await closed(); go(asked); await sees("Nobody can say yet"); go(waiting); await sees("Everything here is decided"); log.push("discussions and suggestions survive export, deletion and import");
  },
  async companionoffline() {
    await load(); clipboard(); go("#/library"); await tap("The Lantern Road"); await tap("Finished chapter 8"); await position(8); await tap("Discuss");
    await tap("Refresh my memory"); noFuture(8, "The prompt"); await tap("Copy"); await sees("The text is copied"); check(copied.includes("zq8z"), "a prompt is made without a connection, with the newest chapter");
    clipboard(false); await tap("Copy it again"); await tap("Copy"); await sees("did not allow copying"); check([...doc().querySelectorAll("dialog textarea")].at(-1).value.includes("NO SPOILERS"), "where copying is refused, the text can be selected"); await tap("I copied it"); await closed();
    await tap("Back"); await until(() => doc().querySelector(".topics"), "the workspace"); check([...doc().querySelectorAll(".rows small")].filter((s) => s.textContent.startsWith("Waiting for an answer")).length === 1, "copying again asks only once");
  },
  async companionlayout() {
    await load(); go("#/library");
    // The Reading screen also has a Discuss button. Wait for the title's link through both navigation steps.
    (await until(() => pick("main .rows a", "The Lantern Road"), "the library row")).click();
    (await until(() => pick("main a", "Discuss"), "the title's discussion link")).click();
    await until(() => doc().querySelector(".topics"), "the workspace");
    const home = win().location.hash, links = [...doc().querySelectorAll(".rows a")].map((a) => a.getAttribute("href"));
    for (const [width, height] of [[320, 568], [430, 932]]) for (const theme of ["light", "dark"]) {
      localStorage.setItem("theme", theme); Object.assign(frame, { width, height }); await load();
      for (const hash of [home, home.replace("talk", "title"), ...links]) { go(hash); await until(() => doc().querySelector("main").children.length, hash); await pause(60); layout(`${width} ${theme} ${hash.slice(0, 9)}`); }
      go(home);
      for (const name of ["Theories", "Find things to record", "Write down your thoughts"]) { await tap(name); await until(() => doc().querySelector("dialog[open]"), name); doc().querySelectorAll("dialog details").forEach((d) => { d.open = true; }); await pause(260); const d = doc().querySelector("dialog"); fits(d, `${width} ${name}`); layout(`${width} ${theme} ${name}`); await tap("Close"); await closed(); }
    }
    localStorage.removeItem("theme");
  },
  // From rated and tagged stories to the next one, with every conclusion open to correction.
  async discovery() {
    const add = async (name, status) => { go("#/library"); await tap("Add a title"); await fill("Title", name); await tap(status); pick("dialog button[type=submit]", "Add").click(); await closed(); await sees(name); await until(() => pick("button", "Add tags"), "its page"); return win().location.hash; };
    const tag = async (...names) => { await tap(pick("main button", "Edit tags") ? "Edit tags" : "Add tags"); for (const [kind, name] of names) { await tap(kind); await fill(kind === "Personal tags" ? "Your own tag" : `Add a ${kind.toLowerCase().slice(0, -1)}`, name); await tap("Add"); await until(() => [...doc().querySelectorAll("dialog button")].some((b) => named(b).toLowerCase() === `remove ${name}`.toLowerCase()), `the tag ${name}`); } await tap("Save"); await closed(); };
    const rate = async (n) => { await tap("Your rating"); await until(() => pick("dialog button", String(n)), "ratings"); await tap(String(n)); doc().querySelector("dialog textarea").value = "SECRET-ENDING"; await tap("Save"); await closed(); await sees(`${n} of 5`); };
    await load(); clipboard(); go("#/discover"); await sees("not enough to go on yet"); await sees("Your planned list is empty"); go("#/taste"); await sees("nothing can be said about your taste"); log.push("with nothing recorded, nothing is concluded");
    const first = await add("Quiet Harbour", "Completed"); await tag(["Genres", "Fantasy"], ["Moods", "Cosy"], ["Personal tags", "Tablet shelf"]); await rate(5);
    await tap("Why you finished"); await tap("Enjoyed it to the end"); await fill("In your own words", "SECRET-NOTE"); await tap("Save"); await closed(); await sees("Enjoyed it to the end. SECRET-NOTE");
    go("#/taste"); await sees("Too little to say (2)"); check(!doc().body.innerText.includes("You seem to like"), "one rating is not a pattern");
    await add("The Tin Lantern", "Completed"); await tap("Add tags"); await until(() => pick("dialog button", "Add Fantasy"), "a tag used before"); await tap("Add Fantasy"); await tap("Moods"); await tap("Add Cosy"); await tap("Save"); await closed(); await sees("Fantasy"); await rate(4); log.push("tags used before take one tap");
    const next = await add("Paper Moons", "Planned"); await tag(["Genres", "fantasy"], ["Moods", "Cosy"]); check(doc().querySelector("main .tags").textContent.includes("Fantasy"), "typing a known tag finds it, whatever the spelling"); await tap("Why it interests you"); await tap("The premise"); await tap("Save"); await closed(); await sees("The premise");
    await add("Bare Shelf", "Planned"); const left = await add("Stone Winter", "Dropped"); await tag(["Genres", "Horror"]); await tap("Why you dropped it"); await tap("The pace"); await tap("Save"); await closed(); await sees("The pace");
    const paused = await add("Half Bridge", "Paused"); await tap("Why you paused"); await tap("No time"); await tap("Save"); await closed(); await sees("No time");

    go("#/library"); await tap("What to read next"); await sees("Fits what you like"); const cards = () => [...doc().querySelectorAll("main .card .name")].map((a) => a.textContent).join();
    check(cards() === "Paper Moons,Bare Shelf,Half Bridge", `the best fit comes first (${cards()})`); await sees("You rated Quiet Harbour and The Tin Lantern 4 or 5"); await sees("Shares Fantasy and Cosy with"); await sees("Too little to say"); await sees("Why you paused: no time"); check(!doc().body.innerText.includes("SECRET"), "no note is shown among suggestions");
    await tap("Filter"); await tap("Cosy"); await tap("Show"); await closed(); await until(() => cards() === "Paper Moons", "the filter"); await tap("Clear"); await until(() => cards().includes("Bare Shelf"), "everything again");
    await tap("Filter"); await tap("Short"); await tap("Show"); await closed(); await sees("3 more are not shown"); await tap("Clear"); log.push("a missing length is not taken for a wrong one");

    await tap("Your taste"); await sees("You seem to like"); await tap("Fantasy"); await sees("What do you say?"); await tap("I would rather not"); await closed(); await sees("points the other way"); go("#/discover"); await sees("Something for, something against");
    go("#/taste"); await tap("Fantasy"); await tap("Draw no conclusion"); await closed(); await sees("You asked for no conclusion"); await tap("Fantasy"); await tap("Go by my ratings again"); await closed(); await until(() => !doc().body.innerText.includes("You asked for no conclusion"), "the ratings speaking again");
    await tap("Say what you like"); await tap("Themes"); await tap("Add Found family"); await tap("Save"); await closed(); await sees("Found family"); await sees("You said so"); await load(); go("#/taste"); await sees("Found family"); log.push("every conclusion can be corrected, and corrections are kept");

    clipboard(); go("#/discover"); await tap("Ask an assistant"); await fill("What are you in the mood for?", "Something finished"); const text = () => doc().querySelector("dialog details textarea[rows='12']").value;
    check(text().includes("Quiet Harbour") && text().includes("No spoilers") && text().includes("Something finished") && !text().includes("Stone Winter") && !/SECRET|Tablet|of 5\)/.test(text()), "the text holds only what is chosen");
    const boxes = () => [...doc().querySelectorAll("dialog label.switch")], box = (name) => boxes().find((l) => l.textContent.startsWith(name)).querySelector("input"); box("Stories you enjoyed").checked && box("Stories you enjoyed").click(); check(!text().includes("STORIES I ENJOYED"), "a part can be left out"); box("Stories you enjoyed").click(); box("Why you dropped").click(); box("The ratings themselves").click();
    check(text().includes("Quiet Harbour (5 of 5)") && text().includes("Stone Winter: the pace") && !text().includes("SECRET"), "and others added"); boxes().find((l) => l.textContent === "Quiet Harbour").querySelector("input").click(); check(!text().includes("Quiet Harbour"), "down to one story");
    await tap("Close"); await closed(); await tap("Ask an assistant"); await until(() => labelled("What are you in the mood for?")?.value === "Something finished", "the wish being kept"); check(!text().includes("Quiet Harbour"), "choices are remembered"); await tap("Copy"); await sees("Ideas from an assistant"); check(copied.includes("Something finished"), "it is copied");
    pasted = "Here:\n1. **1984** | George Orwell | genre: Science fiction | Bleak\n2. Paper Moons | Someone | | again\n3. <b>Odd</b> | Nobody | mood: Cosy | why"; await paste(); await tap("Show the suggestions"); await sees("Already in your library, planned"); await sees("can be made up"); await sees("<b>Odd</b>"); check(pick("dialog button", "Choose what to add").disabled, "nothing is chosen for the reader");
    box("<b>Odd</b>").click(); [...doc().querySelectorAll("dialog .card")].at(-1).querySelectorAll("input")[1].click(); await tap("Add 1 to planned"); await closed(); await sees("<b>Odd</b>"); await sees("Check that it exists"); await sees("release status not checked"); check(!doc().body.innerText.includes("1984"), "only what was chosen is added");
    await tap("Add an idea"); await fill("Title", "From A Friend"); await tap("Add to planned"); await sees("1 added"); await fill("Title", "paper moons"); await sees("You already have Paper Moons"); await tap("Close"); await closed(); await sees("From A Friend");
    [...doc().querySelectorAll("main .card")].find((c) => c.textContent.includes("Paper Moons")).querySelector(".primary").click(); await sees("on your Reading screen"); await until(() => !cards().includes("Paper Moons"), "it leaving the list"); await tap("Undo"); await until(() => cards().includes("Paper Moons"), "it coming back");

    go(paused); await tap("Finished chapter 1"); await position(1); await sees("Earlier reasons"); check(!pick("main button", "Why you paused"), "a reason ends with the pause"); await tap("Undo"); await until(() => pick("main button", "Why you paused")?.textContent.includes("No time"), "and returns with it");
    go(first); await tap("Stories with the tag Cosy"); await until(() => doc().querySelector(".filtered"), "the library narrowed down"); const rows = () => doc().querySelectorAll("main .rows a").length; check(rows() === 4, `a tag leads to its stories (${rows()})`); await tap("Filter"); await tap("4 or 5"); await tap("Show"); await closed(); check(rows() === 2, "filters combine"); await tap("Clear"); await until(() => rows() > 4, "all of them");
    let file; const make = win().URL.createObjectURL; win().URL.createObjectURL = (b) => { file = b; return make.call(win().URL, b); }; go("#/settings"); (await until(() => pick("main button", "Export"), "Export")).click(); await sees("can be read back"); await tap("Save as a file"); await until(() => file, "a file"); await tap("Close"); await closed(); const saved = await file.text();
    await choose(saved); await sees("Everything in this file is already here"); await tap("Close"); await closed(); go(first); await tap("Edit"); await tap("Delete this title"); await tap("Delete"); await until(() => win().location.hash === "#/library", "it being deleted"); await choose(saved); await tap("Bring back"); await tap("Import "); await closed(); go(first); await sees("SECRET-NOTE"); await sees("Cosy"); log.push("tags, reasons and tastes come back from a file");
    go("#/settings"); await tap("Try a demo story"); await sees("made-up story"); check(!pick("main button", "Add tags"), "the demo has no tags"); go("#/taste"); await sees("Drawn from 2 rated stories"); go(next); await sees("Paper Moons"); go(left); await sees("Stone Winter");
    await kept();
  },
  async discoveryoffline() {
    await load(); go("#/discover"); await sees("Fits what you like"); await sees("You rated Quiet Harbour and The Tin Lantern 4 or 5"); await tap("Your taste"); await sees("Found family"); log.push("all of it works without a connection");
  },
  async discoverylayout() {
    await load(); const title = `#/title/${encodeURIComponent((await new Promise((done) => { indexedDB.open("codex-phone").onsuccess = (e) => { const all = e.target.result.transaction("titles").objectStore("titles").getAll(); all.onsuccess = () => { e.target.result.close(); done(all.result); }; }; })).find((t) => t.title === "Quiet Harbour").id)}`;
    for (const [width, height, size] of [[320, 568, ""], [375, 667, ""], [430, 932, ""], [320, 568, "23px"]]) for (const theme of ["light", "dark"]) {
      localStorage.setItem("theme", theme); Object.assign(frame, { width, height }); await load(); doc().documentElement.style.fontSize = size;
      const where = `${width} ${size} ${theme}`, look = async (hash, names) => { go(hash); await until(() => win().location.hash === hash && doc().querySelector("main").children.length, hash); await pause(60); layout(`${where} ${hash.slice(0, 10)}`); for (const name of names) { await tap(name); await until(() => doc().querySelector("dialog[open]"), name); doc().querySelectorAll("dialog details").forEach((d) => { d.open = true; }); await pause(260); fits(doc().querySelector("dialog"), `${where} ${name}`); layout(`${where} ${name}`); await tap("Close"); await closed(); } };
      await look("#/discover", ["Filter", "Ask an assistant", "Add an idea", "Paste an assistant's list"]); await look("#/taste", ["Say what you like", "Cosy"]); await look(title, ["Edit tags", "Your rating", "Why you finished"]); await look("#/library", ["Filter"]);
    }
    localStorage.removeItem("theme");
  },
  async upgrade() { await older(1); },
  async upgradesecond() { await older(2); },
  // Version 1.0.0, which many months of reading may be stored with.
  async upgradefourth() {
    await older(4); go("#/library"); await tap("Old"); await sees("4 of 5"); await sees("Not noted"); await tap("Add tags"); await tap("Add Fantasy"); await tap("Save"); await closed(); await sees("Fantasy"); go("#/taste"); await tap("Say what you like"); await tap("Add Mystery"); await tap("Save"); await closed(); await sees("You said so");
    await load(); go("#/taste"); await sees("Drawn from 1 rated story, 1 of them with tags"); await sees("Mystery"); go("#/library"); await tap("Old"); await sees("Fantasy"); await sees("Kept thought"); await tap("Discuss"); await sees("A kept question"); log.push("ratings from before count, and tags can be added");
  },
  async update() {
    await load(); await until(() => doc().body.innerText.includes("A new version is ready"), "the offer of a new version", 1200);  // The browser takes several seconds to fetch it.
    const old = win(); old.marker = true;
    await tap("Update");
    await until(() => !win().marker && doc().querySelector(".tabs"), "the new version starting");
    go("#/library"); await sees("Ch. 12");
    check((await caches.keys()).length === 1, "only the new version is kept");
  },
};

// Says every five seconds that it is still going, so that silence can be told apart from slowness.
const begun = performance.now();
setInterval(() => fetch("/result", { method: "POST", body: JSON.stringify({ beat: `${run} after ${Math.round(performance.now() - begun)} ms, ${document.visibilityState}, ${log.length} checks, at ${win()?.location.href}` }) }).catch(() => {}), 5000);
let error = null;
addEventListener("error", (e) => { error ??= e.message; });
try { await runs[run](); } catch (problem) { error = `${problem.message}\nPassed before that:\n${log.slice(-5).join("\n")}`; }
// The simulator loses a request now and then, and with it the answer to a walk that went well.
for (let turn = 0; turn < 5; turn++) {
  if (turn) log.push(`SLOW ANSWER: sent ${turn + 1} times`);
  if (await fetch("/result", { method: "POST", body: JSON.stringify({ run, error, log }), signal: AbortSignal.timeout(8000) }).then(() => true, () => false)) break;
}
