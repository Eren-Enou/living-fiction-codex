// Starting up, moving between screens, and updating the program.

import { start, state, onChange } from "./store.js";
import { h, icon, toast } from "./ui.js";
import { historyView, journalView, libraryView, nowView, titleView } from "./views.js";
import { codexView } from "./codexviews.js";
import { reviewView, talkView } from "./talkviews.js";
import { installed, settingsView } from "./settings.js";
import { guideView } from "./guide.js";
import { discoverView, tasteView } from "./discoverviews.js";
import { VERSION, update } from "./about.js";

const TABS = [["", "Reading", "now", nowView], ["library", "Library", "library", libraryView], ["journal", "Journal", "journal", journalView], ["history", "History", "history", historyView]];
const root = document.getElementById("app"), places = new Map();
let shown = null;

const top = h("header", { class: "top" }), main = h("main", { id: "main", tabindex: "-1" }), tabs = h("nav", { class: "tabs", "aria-label": "Main" });

history.scrollRestoration = "manual";

// A fault in one screen must not lock the reader out of the others, least of all out of saving a copy.
function draw() {
  try { show(); } catch (problem) {
    console.error(problem);
    top.replaceChildren(h("a", { class: "round", href: "#/library", "aria-label": "Back" }, icon("back")), h("h1", {}, "Something went wrong"));
    main.replaceChildren(h("div", { class: "welcome" }, h("p", {}, "This screen could not be shown. Your data has not been changed."), h("p", { class: "hint" }, String(problem?.message ?? problem)),
      h("a", { class: "button primary wide", href: location.hash === "#/settings" ? "#/" : "#/settings" }, location.hash === "#/settings" ? "Open Reading" : "Open Settings to save a copy")));
    shown = null;
  }
}

function show() {
  const [, name = "", id, entry] = location.hash.split("/"), here = location.hash || "#/";
  const tab = TABS.find(([key]) => key === name);
  const moved = shown !== here;
  const of = decodeURIComponent(id ?? ""), part = entry && decodeURIComponent(entry), story = { title: titleView, codex: codexView, talk: talkView, review: reviewView };
  const view = name === "title" ? titleView(of) : Object.hasOwn(story, name) ? story[name](of, part, draw, moved) : name === "settings" ? settingsView() : name === "guide" ? guideView() : name === "discover" ? discoverView(moved) : name === "taste" ? tasteView() : (tab ?? TABS[0])[3](moved);
  if (view.waiting) { if (shown === null) main.replaceChildren(h("p", { class: "none", role: "status" }, "Opening…")); return; }  // It calls again when its records have been read.
  if (moved && shown !== null && !shown.startsWith("#/title/")) places.set(shown, scrollY);
  // Redrawing must not take the cursor out of a search box.
  const typing = !moved && main.contains(document.activeElement) && document.activeElement.type === "search";
  if (typing) return;
  const focused = !moved && document.activeElement?.dataset?.focus;
  top.replaceChildren(view.back ? h("a", { class: "round", href: view.back, "aria-label": "Back", onclick: (e) => { if (history.state?.inside) { e.preventDefault(); history.back(); } } }, icon("back")) : "",
    h(view.title ? "h1" : "span", {}, view.title), ...(view.actions ?? []));
  main.replaceChildren(...[view.content].flat(Infinity).filter(Boolean));
  const active = Object.hasOwn(story, name) || ["discover", "taste"].includes(name) ? "library" : ["settings", "guide"].includes(name) ? null : tab ? name : "";
  tabs.replaceChildren(...TABS.map(([key, label, picture]) => h("a", { href: `#/${key}`, "aria-current": key === active && "page" }, icon(picture), h("span", {}, label))));
  document.title = view.title ? `${view.title} · Codex` : "Codex";
  if (focused) main.querySelector(`[data-focus="${CSS.escape(focused)}"]`)?.focus({ preventScroll: true });
  if (moved) { scrollTo(0, places.get(here) ?? 0); if (name === "title") places.delete(here); }
  shown = here;
  try { localStorage.setItem("place", JSON.stringify({ hash: ["talk", "review"].includes(name) ? here : "", time: Date.now() })); } catch { /* It opens at the start instead. */ }
}

// iOS often closes the app while the reader is with their assistant. Opened again soon after, it goes on where it was.
function resume() {
  if (location.hash.length > 2) return;
  try { const { hash, time } = JSON.parse(localStorage.getItem("place")) ?? {}; if (hash && Date.now() - time < 3 * 3_600_000) history.replaceState(null, "", hash); } catch { /* Nothing to go back to. */ }
}

async function open() {
  try {
    await start();
  } catch (problem) {
    root.replaceChildren(h("main", { class: "welcome" }, h("h1", {}, "Codex could not open your library"), h("p", {}, problem.message),
      h("p", {}, "Your data has not been changed."), h("button", { class: "primary wide", onclick: () => location.reload() }, "Try again")));
    return;
  }
  root.replaceChildren(top, main, tabs);
  resume();
  onChange(draw);
  // The first screen has nothing to go back to. Every later one does, also after returning to it.
  if (!history.state) history.replaceState({ inside: false }, "");
  addEventListener("hashchange", () => {
    if ((location.hash || "#/") === shown) return;  // Two quick moves give two events, and the first has shown the last page already.
    if (!history.state) history.replaceState({ inside: true }, ""); document.querySelectorAll("dialog[open]").forEach((d) => d.close()); draw();
  });
  draw();
  // Coming back after midnight, "today" is another day.
  document.addEventListener("visibilitychange", () => { if (!document.hidden && !document.querySelector("dialog[open]")) { places.set(shown, scrollY); shown = null; draw(); } });
  try {  // Said once after an update, and never to someone new.
    const before = localStorage.getItem("version");
    if (before !== VERSION) { localStorage.setItem("version", VERSION); if (before || state.titles.size) toast(`Updated to version ${VERSION}.`, "What is new", () => { location.hash = "#/settings"; }); }
  } catch { /* It is said again next time. */ }
  if (installed()) navigator.storage?.persist?.().catch(() => {});
}

function program() {
  if (!("serviceWorker" in navigator)) return;
  const had = Boolean(navigator.serviceWorker.controller);
  let replaced = false;
  navigator.serviceWorker.addEventListener("controllerchange", () => { if (had && !replaced) { replaced = true; location.reload(); } });
  navigator.serviceWorker.register("sw.js", { updateViaCache: "none" }).then((registration) => {
    const offer = (worker) => { if (worker && navigator.serviceWorker.controller) { update.start = () => worker.postMessage("use-new-version"); toast("A new version is ready.", "Update", update.start); } };
    offer(registration.waiting);
    const watch = (worker) => worker?.addEventListener("statechange", () => { if (worker.state === "installed") offer(worker); });
    watch(registration.installing);  // The browser may have found it before this ran, and then says nothing more.
    registration.addEventListener("updatefound", () => watch(registration.installing));
    document.addEventListener("visibilitychange", () => { if (!document.hidden) registration.update().catch(() => {}); });
  }).catch(() => {});  // Without it the app still works, but only with a connection.
}

open();
program();
