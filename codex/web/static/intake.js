// Importing many chapters: choose a source, check what would happen, then save.

import { api, attempt, explain, h, toast } from "./dom.js";
import { guarded } from "./guard.js";

const SOURCES = {
  text: ["Text with chapter headings", ".txt,.md", "Put a line like “Chapter 12: The Bridge” before the text of each chapter."],
  epub: ["EPUB book", ".epub", "Only books without copy protection."],
  list: ["List of titles, links and notes", ".txt,.tsv", "One chapter per line: 12 | The Bridge | https://… | My note. Rows copied from a spreadsheet work too."],
  json: ["Codex chapter file (JSON)", ".json", "The format is described in docs/IMPORTING.md."],
};
const PARTS = { title: "title", body: "text", source_url: "link", note: "note" };
const SHOWN = 300;
const names = (fields) => fields.map((f) => PARTS[f]).join(", ");

const base64 = (file) => new Promise((resolve, reject) => {
  const reader = new FileReader();
  reader.onload = () => resolve(reader.result.slice(reader.result.indexOf(",") + 1));
  reader.onerror = () => reject(new Error("That file could not be read."));
  reader.readAsDataURL(file);
});

export function intakeView(ctx) {
  const { fiction } = ctx, base = `/fictions/${fiction.id}`;
  let source = "text", content = "", numbers = {}, reveal = false;

  const hint = h("small", {});
  const file = h("input", { type: "file", id: "import-file", onchange: () => attempt(async () => {
    const [chosen] = file.files;
    if (!chosen) return;
    if (chosen.size > 60_000_000) throw new Error("That file is too large. Import at most 60 MB at once.");
    content = source === "epub" ? await base64(chosen) : await chosen.text();
    paste.value = "";
    begin();
  }) });
  const paste = h("textarea", { id: "import-text", rows: 7, spellcheck: "false" });
  const pasted = h("div", { class: "field" }, h("label", { for: "import-text" }, "Or paste it"), paste,
    h("div", {}, h("button", { onclick: () => { content = paste.value; file.value = ""; begin(); } }, "Check")));
  const asNotes = h("input", { type: "checkbox", onchange: () => content && begin() });
  const asNotesRow = h("p", {}, h("label", { class: "check" }, asNotes, " These are my own notes, not chapter text"));
  const result = h("div", { "aria-live": "polite" });
  const history = h("div", {});

  const choose = (value) => {
    source = value; content = ""; file.value = "";
    file.accept = SOURCES[value][1];
    hint.textContent = SOURCES[value][2];
    pasted.hidden = value === "epub";
    asNotesRow.hidden = value !== "text";
    if (value !== "text") asNotes.checked = false;
    checker.cancel();
  };
  const request = () => ({ source, content, numbers, reveal, as_notes: asNotes.checked });
  const begin = () => { numbers = {}; reveal = false; check(); };
  // The latest check wins, however long an earlier one takes.
  const checker = guarded({
    clear: () => result.replaceChildren(),
    load: () => api("POST", `${base}/intake/preview`, request()),
    show: (answer) => show(answer),
    fail: (problem) => result.replaceChildren(h("div", { class: "form-error" }, explain(problem))),
  });
  const check = () => checker.open({ fiction: fiction.id, chapter: null });

  // Every section, including those left out, so that they can be put back.
  let all = new Map();
  const show = ({ items, progress }) => {
    if (!Object.keys(numbers).length) all = new Map(items.map((i) => [i.index, i]));
    items.forEach((i) => all.set(i.index, i));
    const now = new Map(items.map((i) => [i.index, i]));
    const bad = items.filter((i) => i.problems.length), adding = items.filter((i) => i.adds.length);
    const kept = items.filter((i) => i.keeps.length), ahead = adding.filter((i) => i.unread), hidden = items.some((i) => i.hidden);
    const set = (index, value) => { numbers[index] = value; check(); };
    const order = (list) => [...list].sort((a, b) => Boolean(b.problems.length) - Boolean(a.problems.length) || a.index - b.index);
    const rows = order([...all.values()].map((i) => now.get(i.index) ?? { ...i, out: true, problems: [], adds: [], keeps: [] }));
    const first = h("input", { type: "number", min: 0, value: progress + 1, "aria-label": "First chapter number", class: "short" });

    result.replaceChildren(h("section", {}, h("h2", {}, `${items.length} ${items.length === 1 ? "chapter" : "chapters"} found`),
      h("ul", { class: "details" },
        h("li", {}, adding.length ? `${adding.length} would add something new.` : "Nothing new to add."),
        kept.length > 0 && h("li", {}, `${kept.length} ${kept.length === 1 ? "differs" : "differ"} from what you already have. Yours is kept.`),
        ahead.length > 0 && h("li", {}, `${ahead.length} past chapter ${progress} will stay hidden until you get there, and your progress does not change.`),
        bad.length > 0 && h("li", { class: "problem" }, `${bad.length} ${bad.length === 1 ? "needs" : "need"} your attention first.`)),
      h("div", { class: "row import-actions" },
        h("button", { class: "primary", disabled: bad.length > 0 || !adding.length, onclick: (e) => save(e.target) }, adding.length ? `Import ${adding.length}` : "Import"),
        h("span", { class: "grow" }),
        h("label", {}, "Number them in order from ", first), h("button", { onclick: () => {
          let n = Number(first.value);
          numbers = Object.fromEntries([...all.values()].map((i) => [i.index, now.has(i.index) ? n++ : null]));
          check();
        } }, "Apply")),
      hidden && h("p", { class: "muted" }, "Titles you have not reached are hidden. ", h("button", { onclick: () => { reveal = true; check(); } }, "Show them anyway")),
      h("ul", { class: "records" }, rows.slice(0, SHOWN).map((i) => h("li", { class: `record import ${i.out ? "out" : ""}` },
        h("input", { type: "checkbox", checked: !i.out, "aria-label": `Include section ${i.index + 1}`, onchange: (e) => set(i.index, e.target.checked ? i.number ?? i.found : null) }),
        h("input", { type: "number", min: 0, class: "short", disabled: i.out, value: i.number ?? "", "aria-label": `Chapter number for section ${i.index + 1}`,
          onchange: (e) => { if (e.target.value) set(i.index, Number(e.target.value)); } }),
        h("div", {}, i.hidden ? h("span", { class: "muted" }, "Title hidden") : i.title || h("span", { class: "muted" }, "No title"),
          i.words > 0 && h("span", { class: "muted" }, `, ${i.words.toLocaleString()} words`), i.note_words > 0 && h("span", { class: "muted" }, ", with a note"),
          i.problems.map((p) => h("p", { class: "problem" }, p)),
          i.keeps.length > 0 && h("p", { class: "warning" }, `You already have a different ${names(i.keeps)}. It is kept.`)),
        h("span", { class: "muted small" }, i.out ? "Left out" : i.adds.length ? `Adds ${names(i.adds)}` : i.problems.length ? "" : "Nothing new")))),
      rows.length > SHOWN && h("p", { class: "muted" }, `and ${rows.length - SHOWN} more, not listed here.`)));
  };

  const save = (button) => attempt(async () => {
    button.disabled = true;
    try {
      const done = await api("POST", `${base}/intake`, request());
      toast(`Imported ${done.chapters} ${done.chapters === 1 ? "chapter" : "chapters"}.${done.unread ? ` ${done.unread} past your progress will stay hidden until you get there.` : ""}`);
      ctx.visit(ctx.latest("chapters"));
    } finally { button.disabled = false; }
  });

  api("GET", `${base}/imports`).then((past) => {
    if (past.length) {
      history.replaceChildren(h("section", {}, h("h2", {}, "Earlier imports"), h("ul", { class: "records" }, past.map((i) => h("li", { class: "record" },
        h("div", {}, `${SOURCES[i.source]?.[0] ?? i.source}, ${i.chapters} ${i.chapters === 1 ? "chapter" : "chapters"}`),
        h("span", { class: "muted small" }, new Date(`${i.created_at}Z`.replace("ZZ", "Z")).toLocaleString()),
        h("button", { onclick: () => attempt(async () => { await api("POST", `${base}/imports/${i.id}/undo`); toast("Undone. Anything you changed since was kept."); ctx.reload(); }) }, "Undo"))))));
    }
  }).catch(() => {});

  const picker = h("select", { id: "import-source", onchange: (e) => choose(e.target.value) }, Object.entries(SOURCES).map(([k, [l]]) => h("option", { value: k }, l)));
  const page = h("div", { class: "chapter-page" }, h("header", { class: "page-head" }, h("h1", {}, "Import chapters"),
    h("p", { class: "muted" }, "Bring in material you already have and are allowed to keep. It stays on this computer. Nothing you have written is replaced.")),
  h("div", { class: "chapter-form" },
    h("div", { class: "pair" }, h("div", { class: "field" }, h("label", { for: "import-source" }, "What you have"), picker, hint),
      h("div", { class: "field" }, h("label", { for: "import-file" }, "Choose a file"), file)),
    pasted, asNotesRow),
  result, history);
  choose(source);
  return page;
}
