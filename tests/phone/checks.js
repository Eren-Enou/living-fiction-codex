// Uses the phone app the way a reader does: through its screens, in a frame the size of a phone.
const run = new URLSearchParams(location.search).get("run"), log = [];
const frame = Object.assign(document.createElement("iframe"), { width: 375, height: 667, style: "border:0" });
document.body.append(frame);
const win = () => frame.contentWindow, doc = () => frame.contentDocument;
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const check = (ok, what) => { if (!ok) throw new Error(what); log.push(what); };
async function until(find, what) {
  for (let i = 0; i < 200; i++) { try { const v = find(); if (v) return v; } catch { /* Still loading. */ } await pause(25); }
  throw new Error(`Never happened: ${what}. The screen says: ${doc()?.body?.innerText.slice(0, 300)}`);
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
async function load() {
  frame.src = "about:blank"; await pause(50);
  frame.src = "/app/"; await until(() => doc().querySelector(".tabs"), "the app opening");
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
  for (const [, chapter] of text.matchAll(/zq(\d+)z/g)) if (Number(chapter) > limit) throw new Error(`${where} shows chapter ${chapter} at ${limit}`);
}

function layout(where) {
  const root = doc().documentElement, wide = root.clientWidth;
  check(root.scrollWidth <= wide, `${where}: nothing is wider than the screen (${root.scrollWidth})`);
  for (const el of doc().querySelectorAll("button, select, input, textarea, .tabs a, a.round, a.button, .rows a")) {
    const box = el.getBoundingClientRect(), target = el.type === "checkbox" ? el.closest("label").getBoundingClientRect() : box;
    if (!box.width || el.classList.contains("sr")) continue;
    if (target.height < 44 || target.width < 40) throw new Error(`${where}: "${named(el) || el.type}" is ${target.width}x${target.height}`);
    if (!el.closest(".chips") && (box.left < -1 || box.right > wide + 1)) throw new Error(`${where}: "${named(el)}" leaves the screen`);
    if (/INPUT|SELECT|TEXTAREA/.test(el.tagName) && parseFloat(win().getComputedStyle(el).fontSize) < 16) throw new Error(`${where}: iOS would zoom into a field`);
  }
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
    await until(() => win().navigator.serviceWorker.controller, "the app being kept for offline use");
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
      for (const hash of ["#/", "#/library", "#/journal", "#/history", "#/settings", title]) {
        go(hash); await until(() => doc().querySelector("main").children.length, hash); await pause(40);
        layout(`${width} ${theme} ${hash.slice(0, 9)}`);
      }
      go("#/");
      for (const name of ["Add a title", "Write", "Change position"]) {
        await tap(name); await until(() => doc().querySelector("dialog[open]"), name); await pause(260);
        const d = doc().querySelector("dialog");
        check(d.scrollWidth <= d.clientWidth, `${width} ${name}: the panel fits`);
        layout(`${width} ${theme} ${name}`);
        await tap("Close"); await closed();
      }
    }
    localStorage.removeItem("theme");
  },
  async offline() {
    check(!(await fetch("/app/app.js").then((r) => r.ok, () => false)), "the server is out of reach");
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
    await choose(text); await sees("Titles: 1 new, 1 already here"); await tap("Import 3"); await closed();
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
    await until(() => win().navigator.serviceWorker.controller, "the app being kept for offline use");
  },
  async codexoffline() {
    await load(); go("#/library"); await tap("The Lantern Road"); await tap("Finished chapter 8"); await position(8);
    go("#/library"); await tap("The Lantern Road"); await tap("Codex"); await until(() => doc().querySelector(".point")?.textContent.startsWith("Now, Ch. 8"), "the codex moving on");
    noFuture(8, "The codex"); check(doc().documentElement.outerHTML.includes("zq8z"), "reading on opens the next chapter's knowledge, without a connection");
    const search = doc().querySelector("input[type=search]"); search.value = "sable"; search.dispatchEvent(new (win().Event)("input")); await sees("Sable Quay");
    log.push("search works without a connection");
  },
  // A phone that holds data from the first version of the app.
  async upgrade() {
    const at = "2026-12-27T10:00:00.000Z", p = (chapter) => ({ volume: null, chapter, page: null });
    const world = { format: "codex-world", version: 1, fiction: { title: "Old", author: "", cover_url: "", source_url: "", status: "reading", current_chapter: 3 }, tables: { chapters: [{ number: 1 }, { number: 9 }],
      entities: [{ id: 1, kind: "character", introduced_in: 1 }], assertions: [{ id: 1, kind: "name", subject_id: 1, predicate: "primary", value: "Orla", known_from: 1 }, { id: 2, kind: "fact", subject_id: 1, predicate: "x", value: "zq9z", known_from: 9 }] } };
    const old = { titles: [{ id: "desktop-1", title: "Old", author: "", format: "serial", status: "reading", ongoing: true, unit: "chapter", length: null, position: p(3), link: "", cover: "", createdAt: at, startedAt: at, finishedAt: null, updatedAt: at }],
      sessions: [{ id: "s", titleId: "desktop-1", unit: "chapter", from: p(1), to: p(3), startedAt: at, endedAt: at, updatedAt: at }],
      journal: [{ id: "j", titleId: "desktop-1", kind: "thought", body: "Kept thought", position: p(2), unit: "chapter", rating: null, outcome: null, createdAt: at, updatedAt: at }],
      worlds: [{ id: "desktop-1-world", titleId: "desktop-1", document: world, updatedAt: at }], meta: [{ id: "changed", value: at }] };
    await new Promise((done, failed) => {
      const request = indexedDB.open("codex-phone", 1);
      request.onupgradeneeded = () => { for (const [store, rows] of Object.entries(old)) { const s = request.result.createObjectStore(store, { keyPath: "id" }); rows.forEach((r) => s.put(r)); } };
      request.onsuccess = () => { request.result.close(); done(); }; request.onerror = failed;
    });
    await load(); await position(3); go("#/journal"); await sees("Kept thought"); go("#/history"); await sees("2 chapters");
    log.push("what the first version stored is all there");
    go("#/library"); await tap("Old"); await tap("Codex"); await sees("Orla"); noFuture(3, "The codex");
    await tap("Record something"); await fill("Who or what?", "Orla"); await fill("What did you learn?", "Keeps bees"); await tap("Save"); await closed(); await load();
    go("#/library"); await tap("Old"); await tap("Codex"); await sees("Keeps bees");
    log.push("its story can be read and added to");
  },
  async update() {
    await load(); await sees("A new version is ready");
    const old = win(); old.marker = true;
    await tap("Update");
    await until(() => !win().marker && doc().querySelector(".tabs"), "the new version starting");
    go("#/library"); await sees("Ch. 12");
    check((await caches.keys()).length === 1, "only the new version is kept");
  },
};

let error = null;
addEventListener("error", (e) => { error ??= e.message; });
try { await runs[run](); } catch (problem) { error = `${problem.message}\nPassed before that:\n${log.slice(-5).join("\n")}`; }
await fetch("/result", { method: "POST", body: JSON.stringify({ error, log }) });
