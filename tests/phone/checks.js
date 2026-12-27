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
  const seen = [...doc().querySelectorAll(selector)].filter((e) => e.getClientRects().length);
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
    const choose = (content) => {
      win().HTMLInputElement.prototype.click = function () {
        const files = new (win().DataTransfer)(); files.items.add(new (win().File)([content], "x.json")); this.files = files.files; this.dispatchEvent(new (win().Event)("change"));
      };
      go("#/settings");
      return tap("Import");
    };
    await choose(text.slice(0, -20)); await sees("cut short");
    await choose(text); await sees("Titles: 1 new, 1 already here"); await tap("Import 3"); await closed();
    go("#/library"); await sees("The Glass Orchard");
    await choose(text); await sees("Everything in this file is already here"); await tap("Close"); await closed();
    log.push("a deleted title comes back whole from the file, once");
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
