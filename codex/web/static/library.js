// The shelf: every fiction, with ways to narrow it down and pick up where the reader stopped.

import { ago, api, attempt, h, toast } from "./dom.js";
import { STATUS, fictionForm } from "./forms.js";
import { importWorld } from "./manage.js";

const SORTS = {
  recent: ["Recently read", (a, b) => (b.last_read_at ?? "").localeCompare(a.last_read_at ?? "") || a.title.localeCompare(b.title)],
  title: ["Title", (a, b) => a.title.localeCompare(b.title)],
  author: ["Author", (a, b) => a.author.localeCompare(b.author) || a.title.localeCompare(b.title)],
};
const chosen = { q: "", status: "all", sort: "recent" };
const fold = (s) => s.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase();

export function select(fictions, { q, status, sort }) {
  const words = fold(q).split(/\s+/).filter(Boolean);
  return fictions
    .filter((f) => (status === "all" || f.status === status) && words.every((w) => fold(`${f.title} ${f.author}`).includes(w)))
    .sort(SORTS[sort][1]);
}

function cover(fiction, hue) {
  const box = h("div", { class: "cover", style: `--hue:${hue(fiction.id)}` }, h("span", { "aria-hidden": "true" }, fiction.title));
  if (fiction.cover_url) box.append(h("img", { src: fiction.cover_url, alt: "", loading: "lazy", onerror: (e) => e.target.remove() }));
  return box;
}

export function libraryView(fictions, { hue, link, reload, open: visit }) {
  // Someone who starts part-way through a story is asked what they know so far.
  const open = (id, data) => visit(link(id, data?.current_chapter > 0 ? "start" : "refresher"));
  const bring = h("button", { onclick: () => importWorld(open) }, "Import a world");
  const demo = h("button", { onclick: () => attempt(async () => { await api("POST", "/demo"); reload(); }) }, "Add the demo stories");
  const add = h("button", { class: "primary", onclick: () => fictionForm(null, open) }, "Add a fiction");
  if (!fictions.length) {
    return h("main", { class: "library" }, h("h1", {}, "Your library"),
      h("div", { class: "blank" }, h("p", {}, "Keep track of who is who in every story you follow, without spoiling yourself. Add a fiction, or look around the demo stories first."),
        h("div", { class: "row" }, add, bring, demo)));
  }

  const list = h("ul", { class: "shelf" });
  const count = h("p", { class: "muted", role: "status" });
  const draw = () => {
    const shown = select(fictions, chosen);
    count.textContent = shown.length === fictions.length ? `${fictions.length} ${fictions.length === 1 ? "story" : "stories"}` : `${shown.length} of ${fictions.length} stories`;
    list.replaceChildren(...shown.map((f) => card(f, hue, link)));
    if (!shown.length) list.append(h("li", { class: "empty" }, "No stories match."));
  };
  const statuses = [["all", `Any status (${fictions.length})`], ...STATUS.map(([k, l]) => [k, `${l} (${fictions.filter((f) => f.status === k).length})`])];
  const picker = (label, key, options) => h("select", { "aria-label": label, onchange: (e) => { chosen[key] = e.target.value; draw(); } },
    options.map(([v, l]) => h("option", { value: v, selected: v === chosen[key] }, l)));
  draw();
  return h("main", { class: "library" },
    h("header", { class: "row" }, h("h1", {}, "Your library"), h("span", { class: "grow" }), demo, bring, add),
    h("div", { class: "row filters", role: "search" },
      h("input", { type: "search", placeholder: "Title or author", "aria-label": "Search by title or author", value: chosen.q, oninput: (e) => { chosen.q = e.target.value; draw(); } }),
      picker("Filter by status", "status", statuses), picker("Sort by", "sort", Object.entries(SORTS).map(([k, [l]]) => [k, `Sort: ${l.toLowerCase()}`])), count),
    list,
    h("footer", { class: "row muted" }, h("span", {}, "Everything is stored on this computer."),
      h("button", { onclick: () => attempt(async () => toast(`Backed up to ${(await api("POST", "/backup")).file}`)) }, "Back up now")));
}

function card(f, hue, link) {
  const verb = f.current_chapter === 0 ? "Start" : ["reading", "paused"].includes(f.status) ? "Resume" : "Open";
  const status = STATUS.find(([k]) => k === f.status)[1];
  return h("li", {}, cover(f, hue), h("div", {},
    h("h2", {}, h("a", { href: link(f.id, "refresher") }, f.title)), f.author && h("p", { class: "muted" }, f.author),
    h("p", {}, f.current_chapter ? `Read to chapter ${f.current_chapter}` : "Not started"),
    h("p", { class: "muted" }, `${status}${f.last_read_at ? `, updated ${ago(f.last_read_at)}` : ""}`),
    (f.to_review > 0 || f.to_process > 0) && h("p", { class: "row" }, f.to_review > 0 && h("a", { href: link(f.id, "review") }, `${f.to_review} to review`),
      f.to_process > 0 && h("a", { href: link(f.id, "chapters", f.next_to_process), "aria-label": `Extract chapter ${f.next_to_process} of ${f.title}` }, `${f.to_process} to extract`)),
    h("div", { class: "row" },
      h("a", { class: "button", href: link(f.id, "refresher"), "aria-label": `${verb} ${f.title}` }, verb),
      h("a", { href: link(f.id, "chapters", f.current_chapter + 1), "aria-label": `Log chapter ${f.current_chapter + 1} of ${f.title}` }, `Log ch ${f.current_chapter + 1}`),
      f.source_url && h("a", { href: f.source_url, target: "_blank", rel: "noopener noreferrer", "aria-label": `Story page for ${f.title}` }, "Story page ↗"))));
}
