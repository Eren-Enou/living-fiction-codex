// Routing, the library, and the frame around a world.

import { chaptersView } from "./chapter.js";
import { api, h, toast } from "./dom.js";
import { guarded } from "./guard.js";
import { KINDS, fictionForm, progressForm } from "./forms.js";
import { intakeView } from "./intake.js";
import { libraryView } from "./library.js";
import { duplicatesView, exportForm, renumberForm } from "./manage.js";
import { onboardView } from "./onboard.js";
import { reviewView } from "./review.js";
import { codexView, refresherView, relationshipsView, thoughtsView, timelineView } from "./views.js";

const root = document.getElementById("app");
const TABS = {
  refresher: ["Refresher", refresherView], codex: ["Codex", codexView],
  relationships: ["Relationships", relationshipsView], timeline: ["Timeline", timelineView],
  review: ["Review", reviewView],
  thoughts: ["Theories and notes", thoughtsView], chapters: ["Chapters", chaptersView],
};
// Pages reached from the Manage menu.
const PAGES = { ...TABS, start: ["Catch up", onboardView], import: ["Import", intakeView], duplicates: ["Duplicates", duplicatesView] };
// Every world gets its own colour, spread around the wheel.
const hue = (id) => (60 + id * 137.5) % 360;

let shell = null;

// Routes: #/  and  #/world/<id>/<tab>/<entry>?ch=<chapter>
function route() {
  const [path, query] = location.hash.slice(1).split("?");
  const [, page, id, tab, entry] = path.split("/");
  const chapter = new URLSearchParams(query).get("ch");
  return page === "world" && Number(id)
    ? { id: Number(id), tab: Object.hasOwn(PAGES, tab ?? "") ? tab : "refresher", entryId: /^\d+$/.test(entry ?? "") ? Number(entry) : null, chapter: chapter === null ? null : Number(chapter) }
    : null;
}

const link = (id, tab, entry, chapter) =>
  `#/world/${id}/${tab}${entry === null || entry === undefined ? "" : `/${entry}`}${chapter === null || chapter === undefined ? "" : `?ch=${chapter}`}`;

// Which records the server sends along with the overview of the world.
const viewOf = ({ tab, entryId }) => ({
  codex: entryId === null ? {} : { view: "entry", id: entryId },
  chapters: entryId === null ? {} : { view: "chapter", id: entryId },
  start: {}, import: {}, duplicates: {},
  review: { view: "review", ...(entryId === null ? {} : { id: entryId }) },
}[tab] ?? { view: tab });
// Further choices within one tab, such as a page of the timeline. Forgotten on leaving it.
let extras = {}, extrasFor = "";

// Entries by every id they have had, so records can be labelled without searching.
function index(world) {
  world.byId = new Map();
  for (const e of world.entries) for (const i of [e.id, ...e.merged_ids]) world.byId.set(i, e);
  return world;
}

// Leaving a world or chapter takes everything that belonged to it off the screen.
function clear({ fiction }) {
  document.querySelectorAll("dialog").forEach((dialog) => dialog.remove());
  toast.clear();
  if (shell && shell.id === fiction) shell.clear();
  else { shell?.close(); shell = null; root.replaceChildren(); }
}

const page = guarded({
  clear,
  async load({ fiction: id, chapter, at }) {
    if (id === null) return { fictions: await api("GET", "/fictions") };
    const query = new URLSearchParams({ ...extras, ...viewOf(at) });
    if (chapter !== null) query.set("chapter", chapter);
    return api("GET", `/fictions/${id}/world?${query}`);
  },
  show(answer, { fiction, at }) {
    if (fiction === null) {
      document.title = "Living Fiction Codex";
      root.replaceChildren(libraryView(answer.fictions, { hue, link, reload: show, open: (to) => { location.hash = to; } }));
      return;
    }
    shell ??= frame(fiction);
    shell.update(answer, at);
  },
  fail(problem, { at }) {
    shell?.close();
    shell = null;
    root.replaceChildren(h("main", { class: "blank" }, h("h1", {}, "This page could not be opened"),
      h("p", {}, problem.message), at && h("p", {}, h("a", { href: link(at.id, at.tab) }, "Open at your latest chapter")),
      h("a", { href: "#/" }, "Back to the library")));
  },
});

function show() {
  const at = route();
  const place = at ? `${at.id}/${at.tab}` : "";
  if (place !== extrasFor) { extras = {}; extrasFor = place; }
  return page.open({ fiction: at?.id ?? null, chapter: at?.chapter ?? null, at });
}

function frame(id) {
  let fiction, world, at, scrub, searchTimer, open = true;
  const past = () => world.chapter < fiction.current_chapter;
  const chapterParam = () => (past() ? world.chapter : null);
  const go = (chapter) => {
    if (!open) return;
    const target = Math.min(Math.max(chapter, 0), fiction.current_chapter);
    history.replaceState(null, "", link(id, at.tab, at.entryId, target === fiction.current_chapter ? null : target));
    show();
  };
  const latest = () => { if (!open) return; history.replaceState(null, "", link(id, at.tab, at.entryId)); show(); };

  const title = h("a", { class: "world-title" });
  const source = h("span", {});
  const search = h("input", { type: "search", placeholder: "Search what you know", "aria-label": "Search this world" });
  const results = h("div", { class: "results", hidden: true });
  const slider = h("input", { type: "range", min: 0, "aria-label": "View the world as of chapter" });
  const label = h("output", {});
  const back = h("button", { class: "quiet", onclick: () => go(world.chapter - 1), "aria-label": "Previous chapter" }, "‹");
  const forward = h("button", { class: "quiet", onclick: () => go(world.chapter + 1), "aria-label": "Next chapter" }, "›");
  const now = h("button", { onclick: () => go(fiction.current_chapter) }, "Return to latest");
  const next = h("a", { class: "button primary" });
  const set = h("button", { class: "quiet", onclick: () => progressForm(fiction, latest) }, "Set progress");
  const nav = h("nav", { "aria-label": "Sections" });
  const main = h("main", {});

  slider.addEventListener("input", () => {
    label.textContent = `Chapter ${slider.value} of ${fiction.current_chapter}`;
    clearTimeout(scrub);
    scrub = setTimeout(() => go(Number(slider.value)), 90);
  });

  const closeSearch = () => { results.hidden = true; };
  const finder = guarded({
    clear: () => { results.replaceChildren(); closeSearch(); },
    load: ({ chapter, q }) => api("GET", `/fictions/${id}/search?chapter=${chapter}&q=${encodeURIComponent(q)}`),
    fail: (problem) => toast(problem.message),
    show(answer, { q }) {
      results.replaceChildren(answer.results.length ? h("ul", {}, answer.results.map((r) => {
        const [tab, entry] = r.type === "entry" ? ["codex", r.id] : [r.type === "chapter" ? "chapters" : "thoughts", null];
        return h("li", {}, h("a", { href: link(id, tab, entry, chapterParam()), onclick: () => { search.value = ""; closeSearch(); } },
          h("strong", {}, r.name), h("span", { class: "muted" }, ` ${KINDS[r.kind]?.[0] ?? r.kind}`),
          r.matches.slice(0, 2).map((m) => h("p", {}, m.text, " ", h("span", { class: "ch" }, `ch ${m.chapter}`)))));
      })) : h("p", { class: "empty" }, `Nothing you know by chapter ${answer.chapter} matches “${q}”.`));
      results.hidden = false;
    },
  });
  const runSearch = () => {
    const q = search.value.trim();
    if (q && world) finder.open({ fiction: id, chapter: world.chapter, q });
    else finder.cancel();
  };
  search.addEventListener("input", () => { clearTimeout(searchTimer); searchTimer = setTimeout(runSearch, 120); });
  search.addEventListener("keydown", (e) => { if (e.key === "Escape") closeSearch(); });
  const box = h("div", { class: "search" }, search, results);
  box.addEventListener("focusout", (e) => { if (!box.contains(e.relatedTarget)) setTimeout(closeSearch, 150); });

  const others = h("div", {});
  const switcher = h("details", { class: "menu left", ontoggle: async () => {
    if (!switcher.open) return;
    try {
      const fictions = (await api("GET", "/fictions")).filter((f) => f.id !== id && f.status !== "dropped").slice(0, 12);
      others.replaceChildren(...fictions.map((f) => h("a", { href: link(f.id, "refresher") }, f.title, h("span", { class: "muted" }, ` ch ${f.current_chapter}`))),
        h("a", { href: "#/" }, "Whole library"));
    } catch (problem) { toast(problem.message); }
  } }, h("summary", {}, "Switch story"), others);
  const manage = h("details", { class: "menu left" }, h("summary", {}, "Manage"), h("div", {},
    h("button", { onclick: () => fictionForm(fiction, show, () => { location.hash = "#/"; show(); }) }, "Edit details"),
    h("a", { href: link(id, "import") }, "Import chapters"), h("a", { href: link(id, "start") }, "Catch up on earlier chapters"),
    h("button", { onclick: () => renumberForm(context()) }, "Change chapter numbers"),
    h("button", { onclick: () => exportForm(context()) }, "Export this world")));

  const head = h("header", { class: "world-head" },
    h("div", { class: "bar" }, h("a", { href: "#/", class: "muted" }, "Library"), title, switcher, manage, source, h("span", { class: "grow" }), box),
    h("div", { class: "bar scrubber" }, back, slider, forward, label, now, h("span", { class: "grow" }), next, set),
    nav);
  const frameEl = h("div", { class: "world", style: `--hue:${hue(id)}` }, head, main);
  root.replaceChildren(frameEl);

  const context = () => ({
      fiction, world, view: world.view, past: past(), entryId: at.entryId, render, reload: () => { if (open) show(); },
      extras, ask: (more) => { if (open) { extras = more; show(); } },
      // One entry with its records, for forms opened from a screen that does not have them.
      entry: async (entryId) => (await api("GET", `/fictions/${id}/world?view=entry&id=${entryId}&chapter=${world.chapter}`)).view,
      latest: (tab, entry) => link(id, tab, entry),
      visit: (href) => { if (open) { if (location.hash === href) show(); else location.hash = href; } },
      href: (tab, entry) => link(id, tab, entry, chapterParam()),
      open: (entry) => { if (open) location.hash = link(id, "codex", entry, chapterParam()); },
  });
  const render = () => {
    const ctx = context();
    // Rebuilding the page loses keyboard focus, so put it back on the same control or the heading.
    const focused = main.contains(document.activeElement) ? document.activeElement.dataset.focus : null;
    main.replaceChildren(PAGES[at.tab][1](ctx));
    if (focused) {
      const heading = main.querySelector("h1");
      heading.tabIndex = -1;
      (main.querySelector(`[data-focus="${focused}"]`) ?? heading).focus({ preventScroll: true });
    }
  };

  return {
    id,
    close() { open = false; clearTimeout(scrub); clearTimeout(searchTimer); finder.cancel(); },
    clear() {
      clearTimeout(searchTimer);
      finder.cancel();
      main.style.minHeight = `${main.offsetHeight}px`;  // Keeps the page from jumping while it reloads.
      main.replaceChildren();
    },
    update(answer, newAt) {
      const moved = !at || at.tab !== newAt.tab || at.entryId !== newAt.entryId;
      world = index(answer); fiction = answer.fiction; at = newAt;
      document.title = `${fiction.title} · Codex`;
      title.textContent = fiction.title;
      title.href = link(id, "refresher", null, chapterParam());
      source.replaceChildren(...(fiction.source_url ? [h("a", { href: fiction.source_url, target: "_blank", rel: "noopener noreferrer", class: "muted" }, "Story page ↗")] : []));
      slider.max = fiction.current_chapter;
      slider.value = world.chapter;
      slider.disabled = fiction.current_chapter === 0;
      slider.style.setProperty("--fill", `${fiction.current_chapter ? (100 * world.chapter) / fiction.current_chapter : 0}%`);
      label.textContent = past() ? `Chapter ${world.chapter} of ${fiction.current_chapter}` : world.chapter ? `Chapter ${world.chapter}, your latest` : "Not started";
      back.disabled = world.chapter === 0;
      forward.disabled = !past();
      now.hidden = !past();
      next.textContent = `Log chapter ${fiction.current_chapter + 1}`;
      next.href = link(id, "chapters", fiction.current_chapter + 1);
      frameEl.classList.toggle("past", past());
      nav.replaceChildren(...Object.entries(TABS).map(([key, [name]]) =>
        h("a", { href: link(id, key, null, chapterParam()), "aria-current": key === at.tab && "page" }, name,
          key === "review" && world.processing.to_review > 0 && h("span", { class: "count" }, String(world.processing.to_review)))));
      const tab = nav.querySelector("[aria-current]");  // On a phone the tabs scroll sideways.
      if (tab && (tab.offsetLeft < nav.scrollLeft || tab.offsetLeft + tab.offsetWidth > nav.scrollLeft + nav.clientWidth)) nav.scrollLeft = tab.offsetLeft - 20;
      if (search.value) runSearch();
      render();
      main.style.minHeight = "";
      if (moved) window.scrollTo(0, 0);
    },
  };
}

// Only one menu open at a time; clicking elsewhere closes it.
document.addEventListener("click", (event) => {
  document.querySelectorAll("details.menu[open]").forEach((menu) => {
    if (!menu.contains(event.target) || event.target.closest("button, .menu a")) menu.open = false;
  });
});
window.addEventListener("hashchange", show);
show();
