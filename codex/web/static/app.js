// Routing, the library, and the frame around a world.

import { ago, api, h, toast } from "./dom.js";
import { guarded } from "./guard.js";
import { KINDS, fictionForm, progressForm } from "./forms.js";
import { chaptersView, codexView, refresherView, relationshipsView, thoughtsView, timelineView } from "./views.js";

const root = document.getElementById("app");
const TABS = {
  refresher: ["Refresher", refresherView], codex: ["Codex", codexView],
  relationships: ["Relationships", relationshipsView], timeline: ["Timeline", timelineView],
  thoughts: ["Theories and notes", thoughtsView], chapters: ["Chapters", chaptersView],
};
// Every world gets its own colour, spread around the wheel.
const hue = (id) => (60 + id * 137.5) % 360;

let shell = null;

// Routes: #/  and  #/world/<id>/<tab>/<entry>?ch=<chapter>
function route() {
  const [path, query] = location.hash.slice(1).split("?");
  const [, page, id, tab, entry] = path.split("/");
  const chapter = new URLSearchParams(query).get("ch");
  return page === "world" && Number(id)
    ? { id: Number(id), tab: TABS[tab] ? tab : "refresher", entryId: Number(entry) || null, chapter: chapter === null ? null : Number(chapter) }
    : null;
}

const link = (id, tab, entry, chapter) =>
  `#/world/${id}/${tab}${entry ? `/${entry}` : ""}${chapter === null || chapter === undefined ? "" : `?ch=${chapter}`}`;

// Leaving a world or chapter takes everything that belonged to it off the screen.
function clear({ fiction }) {
  document.querySelectorAll("dialog").forEach((dialog) => dialog.remove());
  toast.clear();
  if (shell && shell.id === fiction) shell.clear();
  else { shell?.close(); shell = null; root.replaceChildren(); }
}

const page = guarded({
  clear,
  async load({ fiction: id, chapter }) {
    if (id === null) return { fictions: await api("GET", "/fictions") };
    const [fiction, world] = await Promise.all([
      api("GET", `/fictions/${id}`), api("GET", `/fictions/${id}/world${chapter === null ? "" : `?chapter=${chapter}`}`)]);
    return { fiction, world, fiction_id: world.fiction_id, chapter: world.chapter };
  },
  show(answer, { fiction, at }) {
    if (fiction === null) { library(answer.fictions); return; }
    shell ??= frame(fiction);
    shell.update(answer.fiction, answer.world, at);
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
  return page.open({ fiction: at?.id ?? null, chapter: at?.chapter ?? null, at });
}

function cover(fiction) {
  const box = h("div", { class: "cover", style: `--hue:${hue(fiction.id)}` }, h("span", { "aria-hidden": "true" }, fiction.title));
  if (fiction.cover_url) box.append(h("img", { src: fiction.cover_url, alt: "", loading: "lazy", onerror: (e) => e.target.remove() }));
  return box;
}

function library(fictions) {
  document.title = "Living Fiction Codex";
  const open = (id) => { location.hash = link(id, "refresher"); };
  const demo = h("button", { onclick: async () => {
    try { open((await api("POST", "/demo")).id); } catch (problem) { toast(problem.message); }
  } }, "Add the demo story");
  const add = h("button", { class: "primary", onclick: () => fictionForm(null, open) }, "Add a fiction");
  root.replaceChildren(h("main", { class: "library" },
    h("header", { class: "row" }, h("h1", {}, "Your library"), h("span", { class: "grow" }), fictions.length > 0 && [demo, add]),
    fictions.length ? h("ul", { class: "shelf" }, fictions.map((f) => h("li", {},
      h("a", { href: link(f.id, "refresher") }, cover(f),
        h("div", {}, h("h2", {}, f.title), f.author && h("p", { class: "muted" }, f.author),
          h("p", {}, f.current_chapter ? `Read to chapter ${f.current_chapter}` : "Not started"),
          h("p", { class: "muted" }, `${f.status[0].toUpperCase()}${f.status.slice(1)}${f.last_read_at ? `, updated ${ago(f.last_read_at)}` : ""}`))))))
      : h("div", { class: "blank" }, h("p", {}, "Keep track of who is who in every story you follow, without spoiling yourself. Add a fiction, or look around the demo story first."),
        h("div", { class: "row" }, add, demo))));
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
  const next = h("button", { class: "primary", onclick: async () => {
    try { await api("POST", `/fictions/${id}/progress`, { chapter: fiction.current_chapter + 1 }); latest(); } catch (problem) { toast(problem.message); }
  } });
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

  const head = h("header", { class: "world-head" },
    h("div", { class: "bar" }, h("a", { href: "#/", class: "muted" }, "Library"), title, source,
      h("button", { class: "quiet", onclick: () => fictionForm(fiction, show, () => { location.hash = "#/"; show(); }) }, "Edit"), h("span", { class: "grow" }), box),
    h("div", { class: "bar scrubber" }, back, slider, forward, label, now, h("span", { class: "grow" }), next, set),
    nav);
  const frameEl = h("div", { class: "world", style: `--hue:${hue(id)}` }, head, main);
  root.replaceChildren(frameEl);

  const render = () => {
    const ctx = {
      fiction, world, entryId: at.entryId, render, reload: show,
      href: (tab, entry) => link(id, tab, entry, chapterParam()),
      open: (entry) => { if (open) location.hash = link(id, "codex", entry, chapterParam()); },
    };
    main.replaceChildren(TABS[at.tab][1](ctx));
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
    update(newFiction, newWorld, newAt) {
      const moved = !at || at.tab !== newAt.tab || at.entryId !== newAt.entryId;
      fiction = newFiction; world = newWorld; at = newAt;
      document.title = `${fiction.title} · Codex`;
      title.textContent = fiction.title;
      title.href = link(id, "refresher", null, chapterParam());
      source.replaceChildren(...(fiction.source_url ? [h("a", { href: fiction.source_url, target: "_blank", rel: "noopener noreferrer", class: "muted" }, "Story page ↗")] : []));
      slider.max = fiction.current_chapter;
      slider.value = world.chapter;
      slider.disabled = fiction.current_chapter === 0;
      slider.style.setProperty("--fill", `${fiction.current_chapter ? (100 * world.chapter) / fiction.current_chapter : 0}%`);
      label.textContent = past() ? `Chapter ${world.chapter} of ${fiction.current_chapter}` : `Chapter ${world.chapter}, your latest`;
      back.disabled = world.chapter === 0;
      forward.disabled = !past();
      now.hidden = !past();
      next.textContent = `Finished chapter ${fiction.current_chapter + 1}`;
      frameEl.classList.toggle("past", past());
      nav.replaceChildren(...Object.entries(TABS).map(([key, [name]]) =>
        h("a", { href: link(id, key, null, chapterParam()), "aria-current": key === at.tab && "page" }, name)));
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
    if (!menu.contains(event.target) || event.target.closest("button")) menu.open = false;
  });
});
window.addEventListener("hashchange", show);
show();
