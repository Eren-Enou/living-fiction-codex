// The chapter list, and one page per chapter for recording a session and extracting knowledge.

import { api, attempt, explain, h, openForm, toast } from "./dom.js";
import { FACT_LABELS, KINDS, TIE_LABELS, noteForm, remove } from "./forms.js";
import { proposalGroups } from "./review.js";

export const STATES = { empty: "Nothing to process", waiting: "To extract", failed: "Failed", review: "To review", done: "Processed" };

// Typed but unsaved work, kept while the reader looks at other pages.
export const drafts = new Map();

const stateMark = (state) => h("span", { class: `mark ${state === "done" ? "ok" : state === "review" ? "warn" : ""}` }, STATES[state]);

const LISTED = 100;
const TO_DO = ["waiting", "failed"];
const FILTERS = { all: "All", waiting: "To extract", review: "To review", failed: "Failed", done: "Processed", empty: "Nothing to process" };
const chosen = { world: null, state: "all", from: "", to: "", all: false };

// The earliest chapter that still needs work, since later ones are read with what earlier ones taught.
export const nextToProcess = (world, except) => world.chapters.map((c) => c.number)
  .filter((n) => n !== except && TO_DO.includes(world.processing.chapters[n])).sort((a, b) => a - b)[0];

export const filterChapters = (chapters, states, { state, from, to }) => chapters.filter((c) =>
  (state === "all" || states[c.number] === state) && (from === "" || c.number >= Number(from)) && (to === "" || c.number <= Number(to)));

export function chaptersView(ctx) {
  if (ctx.entryId !== null) return chapterPage(ctx, ctx.entryId);
  const { world, fiction } = ctx, states = world.processing.chapters;
  if (chosen.world !== fiction.id) Object.assign(chosen, { world: fiction.id, state: "all", from: "", to: "", all: false });
  const chapters = [...world.chapters].reverse();
  const count = (state) => chapters.filter((c) => states[c.number] === state).length;
  const next = nextToProcess(world), review = world.processing.to_review;
  const list = h("div", {});

  const draw = () => {
    const found = filterChapters(chapters, states, chosen), shown = chosen.all ? found : found.slice(0, LISTED);
    const skippable = found.filter((c) => TO_DO.includes(states[c.number]));
    list.replaceChildren(h("div", { class: "row" }, h("p", { class: "muted", role: "status" }, `${found.length} ${found.length === 1 ? "chapter" : "chapters"}`), h("span", { class: "grow" }),
      (chosen.state !== "all" || chosen.from || chosen.to) && skippable.length > 0 && !ctx.past && h("button", { class: "quiet", onclick: () => openForm({
        title: `Mark ${skippable.length} as processed?`, submit: "Mark as processed", fields: [],
        intro: "They leave the list of chapters to extract. Their text and notes stay, and you can mark any of them as not processed later.",
        onsubmit: async () => { await api("POST", `/fictions/${fiction.id}/chapters/processed`, { chapters: skippable.map((c) => c.number) }); ctx.reload(); },
      }) }, `Skip these ${skippable.length}`)),
    found.length ? h("ul", { class: "records" }, shown.map((c) => h("li", { class: "record" },
      h("span", { class: "ch" }, `ch ${c.number}`),
      h("div", {}, h("a", { href: ctx.href("chapters", c.number) }, c.title || `Chapter ${c.number}`),
        states[c.number] === "failed" && h("p", { class: "problem" }, c.processing_error)),
      stateMark(states[c.number] ?? "empty"))))
      : h("p", { class: "empty" }, chapters.length ? "No chapters match." : "No chapters recorded yet."),
    ...(shown.length < found.length ? [h("button", { onclick: () => { chosen.all = true; draw(); } }, `Show all ${found.length}`)] : []));
  };
  const limit = (key, label) => h("input", { type: "number", min: 0, class: "short", placeholder: label, "aria-label": `${label} chapter`, value: chosen[key],
    oninput: (e) => { chosen[key] = e.target.value; draw(); } });
  draw();
  return h("div", {},
    h("header", { class: "page-head" }, h("h1", {}, "Chapters"),
      h("p", { class: "muted" }, `You have read to chapter ${fiction.current_chapter}. Processing is separate: it shows whether a chapter's knowledge is in the codex.`),
      h("div", { class: "row" },
        next !== undefined && h("a", { class: "button primary", href: ctx.href("chapters", next) }, `Extract chapter ${next} next`),
        review > 0 && h("a", { class: "button", href: ctx.href("review") }, `Review ${review}`),
        h("a", { class: "button", href: ctx.latest("import") }, "Import"),
        h("button", { onclick: () => openForm({
          title: "Open another chapter", submit: "Open",
          fields: [{ name: "number", label: "Chapter number", type: "number", min: 0, required: true, value: Math.max(fiction.current_chapter, 1) }],
          onsubmit: async ({ number }) => ctx.visit(ctx.latest("chapters", number)),
        }) }, "Open another chapter"))),
    chapters.length > 0 && h("div", { class: "row filters" },
      h("select", { "aria-label": "Filter by processing", onchange: (e) => { chosen.state = e.target.value; draw(); } },
        Object.entries(FILTERS).filter(([k]) => k === "all" || k === chosen.state || count(k)).map(([k, l]) => h("option", { value: k, selected: k === chosen.state }, k === "all" ? l : `${l} (${count(k)})`))),
      h("span", { class: "row" }, limit("from", "From"), limit("to", "To"))),
    list);
}

function chapterPage(ctx, number) {
  const { world, fiction } = ctx;
  const upcoming = number > fiction.current_chapter;
  const back = h("p", {}, h("a", { href: ctx.href("chapters") }, "← All chapters"));
  if (number > world.chapter && (!upcoming || ctx.past)) {
    return h("div", {}, back, h("h1", {}, `Chapter ${number}`),
      h("p", { class: "empty" }, `You are viewing chapter ${world.chapter}. `, h("a", { href: ctx.latest("chapters", number) }, `Go to your latest view to open chapter ${number}`), "."));
  }
  const known = world.chapters.find((c) => c.number === number);
  const chapter = known && { ...known, body: ctx.view.body };
  const link = chapter?.source_url || fiction.source_url;
  return h("div", { class: "chapter-page" }, back,
    h("header", { class: "page-head" },
      h("h1", {}, `Chapter ${number}`, chapter?.title && `: ${chapter.title}`),
      h("div", { class: "row" },
        h("span", { class: "mark" }, upcoming ? "Not finished yet" : "Read"),
        !upcoming && stateMark(world.processing.chapters[number] ?? "empty"),
        link && h("a", { href: link, target: "_blank", rel: "noopener noreferrer" }, chapter?.source_url ? "Open this chapter ↗" : "Open story page ↗"),
        h("span", { class: "grow" }),
        number > 0 && h("a", { href: ctx.href("chapters", number - 1) }, "Previous"),
        !upcoming && h("a", { href: number < world.chapter ? ctx.href("chapters", number + 1) : ctx.latest("chapters", number + 1) }, "Next"))),
    recordForm(ctx, number, chapter, upcoming),
    notes(ctx, number),
    upcoming ? h("p", { class: "muted" }, "Once this chapter is saved as finished, you can extract knowledge from its text or your notes here.")
      : extraction(ctx, number, chapter));
}

function notes(ctx, number) {
  const mine = ctx.view.notes ?? [];
  return mine.length > 0 && h("section", {}, h("h2", {}, "Notes on this chapter"),
    h("ul", { class: "notes" }, mine.map((n) => h("li", {}, h("p", {}, n.body), h("div", { class: "row small" }, h("span", { class: "grow" }),
      h("button", { class: "quiet", onclick: () => noteForm(ctx, null, n) }, "Edit"),
      h("button", { class: "quiet", onclick: () => remove(ctx, "notes", n.id, "note") }, "Delete"))))));
}

// Recording

function recordForm(ctx, number, chapter, upcoming) {
  const key = `${ctx.fiction.id}:${number}`;
  const draft = drafts.get(key) ?? {};
  const keep = (field, value) => { draft[field] = value; drafts.set(key, draft); };
  const input = (tag, name, attributes = {}) => h(tag, {
    id: `chapter-${name}`, ...attributes, value: draft[name] ?? chapter?.[name] ?? "", oninput: (e) => keep(name, e.target.value) });
  const field = (name, label, control, hint) => h("div", { class: "field" }, h("label", { for: `chapter-${name}` }, label), control, hint && h("small", {}, hint));

  const title = input("input", "title", { autocomplete: "off" });
  const source = input("input", "source_url", { type: "url", placeholder: "https://" });
  const body = input("textarea", "body", { rows: 8 });
  const note = input("textarea", "note", { rows: 3 });
  const finished = h("input", { type: "checkbox", id: "chapter-finished", checked: draft.finished ?? true, onchange: (e) => keep("finished", e.target.checked) });
  const rows = developments(ctx, number, draft.rows, (value) => keep("rows", value));
  const error = h("div", { class: "form-error", role: "alert" });
  const save = h("button", { class: "primary", type: "submit" }, `Save chapter ${number}`);

  return h("form", { class: "chapter-form", onsubmit: async (event) => {
    event.preventDefault();
    error.replaceChildren();
    save.disabled = true;
    try {
      const data = { note: note.value, developments: rows.read(), finished: upcoming && finished.checked };
      // Nothing is shown about an unread chapter, so blanks there must not erase what may be stored.
      for (const [name, control] of [["title", title], ["source_url", source], ["body", body]]) {
        if (!upcoming || control.value.trim()) data[name] = control.value;
      }
      await api("POST", `/fictions/${ctx.fiction.id}/chapters/${number}/record`, data);
      drafts.delete(key);
      if (upcoming && !data.finished) {
        toast(`Saved. It stays hidden until you finish chapter ${number}.`);
        ctx.visit(ctx.latest("chapters"));
      } else {
        toast(upcoming ? `Saved. You have read to chapter ${number}.` : "Saved.");
        ctx.reload();
      }
    } catch (problem) {
      error.replaceChildren(explain(problem));
    } finally {
      save.disabled = false;
    }
  } },
  h("div", { class: "pair" }, field("title", "Title", title), field("source_url", "Chapter link (optional)", source)),
  field("note", "Add a note", note, `Saved at chapter ${number}. Hidden when you view earlier chapters.`),
  rows.element,
  h("details", { class: "text", open: Boolean(body.value) }, h("summary", {}, "Chapter text or excerpt (optional)"),
    field("body", "Text", body, "Only text you are allowed to keep. It is stored on this computer, and the app never sends it anywhere.")),
  upcoming && h("p", {}, h("label", { class: "check" }, finished, ` I have finished this chapter. Move my progress to ${number}.`)),
  error, h("p", {}, save));
}

// Quick entry of what happened, without opening the codex.
export function developments(ctx, number, saved, changed, legend = "What happened (optional)") {
  const known = ctx.world.entries.filter((e) => e.introduced_in <= number);
  const twice = (e) => known.some((o) => o.id !== e.id && o.name.toLowerCase() === e.name.toLowerCase());
  const label = (e) => (twice(e) ? `${e.name} (${KINDS[e.kind][0].toLowerCase()}, ch ${e.introduced_in})` : e.name);
  const ids = new Map(known.flatMap((e) => [...e.aliases.map((a) => [a.toLowerCase(), e.id])]));
  known.forEach((e) => ids.set(label(e).toLowerCase(), e.id));

  let rows = saved ?? [{}];
  const list = h("div", { class: "developments" });
  const options = (names) => names.map((n) => h("option", { value: n }));

  const reference = (row, i, field, title) => {
    const kind = h("select", { "aria-label": `Kind of new entry, row ${i + 1}`, hidden: true, onchange: (e) => { row[`${field}Kind`] = e.target.value; changed(rows); } },
      Object.entries(KINDS).map(([k, [one]]) => h("option", { value: k, selected: k === (row[`${field}Kind`] ?? "character") }, `New ${one.toLowerCase()}`)));
    const update = () => { const v = (row[field] ?? "").trim(); kind.hidden = !v || ids.has(v.toLowerCase()); };
    const input = h("input", { list: "known-entries", placeholder: title, "aria-label": `${title}, row ${i + 1}`, autocomplete: "off", value: row[field] ?? "",
      oninput: (e) => { row[field] = e.target.value; update(); changed(rows); } });
    update();
    return h("span", { class: "who" }, input, kind);
  };
  const words = (row, i, field, title, listed) => h("input", { placeholder: title, "aria-label": `${title}, row ${i + 1}`, list: listed, autocomplete: "off",
    class: field, value: row[field] ?? "", oninput: (e) => { row[field] = e.target.value; changed(rows); } });

  const draw = () => list.replaceChildren(...rows.map((row, i) => {
    row.kind ??= "fact";
    return h("div", { class: "development", role: "group", "aria-label": `Development ${i + 1}` },
      h("select", { "aria-label": `What to record, row ${i + 1}`, onchange: (e) => { row.kind = e.target.value; changed(rows); draw(); } },
        h("option", { value: "fact", selected: row.kind === "fact" }, "Fact"),
        h("option", { value: "relationship", selected: row.kind === "relationship" }, "Relationship"),
        h("optgroup", { label: "New entry" }, Object.entries(KINDS).map(([k, [one]]) => h("option", { value: k, selected: row.kind === k }, one)))),
      row.kind === "fact" ? [reference(row, i, "who", "Who or what"), words(row, i, "label", "Label, such as rank", "fact-labels"), words(row, i, "text", "What you learned")]
        : row.kind === "relationship" ? [reference(row, i, "who", "Who or what"), words(row, i, "label", "Such as ally of", "tie-labels"), reference(row, i, "whom", "Who or what else")]
          : [words(row, i, "name", "Name"), words(row, i, "text", "What is known (optional)")],
      h("button", { type: "button", class: "quiet", "aria-label": `Remove row ${i + 1}`, onclick: () => { rows = rows.filter((r) => r !== row); changed(rows); draw(); } }, "×"));
  }));
  draw();

  const refer = (row, field) => {
    const typed = (row[field] ?? "").trim(), id = ids.get(typed.toLowerCase());
    return id ? { entity_id: id } : { name: typed, entry_kind: row[`${field}Kind`] ?? "character" };
  };
  const used = (row) => ["who", "whom", "label", "text", "name"].some((f) => (row[f] ?? "").trim());
  return {
    element: h("fieldset", {}, h("legend", {}, legend), list,
      h("button", { type: "button", onclick: () => { rows.push({}); changed(rows); draw(); list.lastElementChild.querySelector("select").focus(); } }, "Add another"),
      h("datalist", { id: "known-entries" }, options(known.map(label))), h("datalist", { id: "fact-labels" }, options(FACT_LABELS)), h("datalist", { id: "tie-labels" }, options(TIE_LABELS)),
      h("small", {}, "Type a name you have not used before to create that entry. To replace or correct something, use the codex.")),
    read: () => rows.filter(used).map((row) => (row.kind === "fact" ? { kind: "fact", about: refer(row, "who"), label: row.label ?? "", text: row.text ?? "" }
      : row.kind === "relationship" ? { kind: "relationship", about: refer(row, "who"), label: row.label ?? "", other: refer(row, "whom") }
        : { kind: "entry", about: { name: row.name ?? "", entry_kind: row.kind, summary: row.text ?? "" } })),
  };
}

// Extraction

function extraction(ctx, number, chapter) {
  const base = `/fictions/${ctx.fiction.id}/chapters/${number}`;
  const key = `${ctx.fiction.id}:${number}:response`;
  const states = ctx.world.processing.chapters, state = states[number] ?? "empty";
  const hasNotes = ctx.view.notes.length > 0;
  const hasRecap = Boolean(ctx.world.checkpoints.find((c) => c.chapter === number)?.recap);
  const batches = ctx.view.batches;
  const anything = chapter?.body || hasNotes || hasRecap;
  const before = ctx.world.chapters.map((c) => c.number).filter((n) => n < number && ["waiting", "failed", "review"].includes(states[n]));

  const material = h("select", { "aria-label": "What to read", onchange: () => prepare() },
    chapter?.body && h("option", { value: "" }, "This chapter's text"), hasRecap && h("option", { value: "checkpoint" }, "Your recap"),
    !chapter?.body && hasNotes && h("option", { value: "notes" }, "Your notes"));
  const include = h("input", { type: "checkbox", onchange: () => prepare() });
  const notesRow = h("p", {}, h("label", { class: "check" }, include, " Include my notes on this chapter"));
  const request = h("div", {});
  const size = h("p", { class: "muted", role: "status" });
  const result = h("div", { "aria-live": "polite" });
  const runners = h("span", { class: "row" });
  const response = h("textarea", { id: "response", rows: 6, value: drafts.get(key) ?? "", spellcheck: "false",
    oninput: (e) => { drafts.set(key, e.target.value); result.replaceChildren(); } });
  const options = () => ({ notes: include.checked || material.value === "notes", checkpoint: material.value === "checkpoint" });

  const imported = ({ new: fresh, batch_id: id }) => {
    drafts.delete(key);
    toast(fresh ? "Added to the review queue. Nothing is in the codex yet." : "You already imported this, so nothing was added.");
    ctx.visit(ctx.href("review", id));
  };
  const run = async (extractor, button) => {
    const { textContent: name } = button;
    button.disabled = true;
    button.textContent = "Working… this can take minutes";
    try { imported(await api("POST", `${base}/extract`, { extractor: extractor.id, ...options() })); } catch (problem) {
      ctx.reload();  // The chapter now says what went wrong.
      toast(problem.message);
    } finally { button.disabled = false; button.textContent = name; }
  };

  let ready = null, asked = 0;
  function prepare() {
    const mine = ++asked, { notes, checkpoint } = options();
    notesRow.hidden = !hasNotes || material.value === "notes";
    request.replaceChildren();
    ready = api("GET", `${base}/request?${new URLSearchParams({ ...(notes && { notes: 1 }), ...(checkpoint && { checkpoint: 1 }) })}`);
    ready.then(({ extractors, size: s }) => {
      if (mine !== asked) return;
      size.replaceChildren(h("span", {}, `About ${s.tokens.toLocaleString()} tokens. It lists ${s.in_full} relevant ${s.in_full === 1 ? "entry" : "entries"} in full`,
        s.by_name ? ` and ${s.by_name} by name` : "", s.left_out ? `. ${s.left_out} older records are left out, and the request says so.` : ".",
        s.large && h("span", { class: "warning" }, " This is unusually long. Many assistants miss things in requests this size, so consider extracting the chapter in parts.")));
      runners.replaceChildren(...extractors.map((x) => {
        const button = h("button", { onclick: () => run(x, button) }, x.id === "demo" ? "Run the demo extractor" : `Run ${x.name}`);
        return button;
      }));
    }).catch((problem) => { if (mine === asked) size.textContent = problem.message; });
  }
  if (anything) prepare();

  return h("section", { class: "extraction" }, h("h2", {}, "Extract knowledge"),
    state === "failed" && h("p", { class: "problem", role: "alert" }, `The last attempt did not work: ${chapter.processing_error} You can try again.`),
    batches.map((b) => {
      const pending = (b.counts.pending ?? 0);
      return h("p", {}, h("a", { href: ctx.href("review", b.id) }, pending ? `Review ${pending} waiting proposal${pending > 1 ? "s" : ""}` : "See the reviewed proposals"), h("span", { class: "muted" }, ` from the ${b.extractor}`));
    }),
    anything && before.length > 0 && h("p", { class: "notice" }, before.length === 1 ? "An earlier chapter is" : `${before.length} earlier chapters are`,
      " not in the codex yet. Working in order gives better results. ", h("a", { href: states[before[0]] === "review" ? ctx.href("review") : ctx.href("chapters", Math.min(...before)) }, "Go to the first")),
    !anything ? h("p", { class: "muted" }, "Add chapter text, an excerpt or a note above first.") : h("ol", { class: "steps" },
      h("li", {}, h("h3", {}, "Copy a request"),
        h("p", { class: "muted" }, `It holds the material and what you knew by chapter ${number}, never anything later. Nothing is sent until you paste it somewhere yourself.`),
        material.options.length > 1 && h("p", {}, material), notesRow, size,
        h("div", { class: "row" }, h("button", { onclick: () => attempt(async () => {
          const { prompt } = await ready;
          const text = h("textarea", { rows: 8, readonly: true, "aria-label": "Extraction request", value: prompt });
          request.replaceChildren(text);
          try { await navigator.clipboard.writeText(prompt); toast("Copied. Paste it into an assistant you choose."); } catch { text.focus(); text.select(); toast("Press Ctrl+C to copy the selected request."); }
        }) }, "Copy extraction request"), runners), request),
      h("li", {}, h("h3", {}, "Paste the reply"),
        h("label", { for: "response", class: "sr" }, "Reply from the assistant"), response,
        h("div", { class: "row" }, h("button", { onclick: async () => {
          try {
            const seen = await api("POST", `${base}/preview`, { response: response.value });
            result.replaceChildren(preview(ctx, seen, () => attempt(async () => imported(await api("POST", `${base}/import`, { response: response.value })))));
          } catch (problem) { result.replaceChildren(h("div", { class: "form-error" }, explain(problem))); }
        } }, "Check reply")), result)),
    h("div", { class: "row" }, state !== "review" && !batches.length && h("button", { class: "quiet", onclick: () => attempt(async () => {
      await api("PUT", `${base}`, { processed: state !== "done" });
      ctx.reload();
    }) }, state !== "done" ? "Nothing to extract: mark as processed" : "Mark as not processed"),
    !TO_DO.includes(state) && nextToProcess(ctx.world, number) !== undefined && h("a", { class: "button", href: ctx.href("chapters", nextToProcess(ctx.world, number)) }, `Extract chapter ${nextToProcess(ctx.world, number)} next`)));
}

function preview(ctx, seen, add) {
  const n = seen.proposals.length, decide = seen.proposals.filter((p) => !p.ready).length;
  return h("div", { class: "preview" },
    h("h3", {}, `${n} proposal${n > 1 ? "s" : ""}`, decide ? `, ${decide} needing a decision` : ""),
    seen.ignored.length > 0 && h("p", { class: "muted" }, `Ignored unknown fields: ${seen.ignored.slice(0, 8).join(", ")}${seen.ignored.length > 8 ? "…" : ""}`),
    seen.already_imported ? h("p", {}, "You have already imported this reply.") : null,
    proposalGroups(ctx, seen),
    h("button", { class: "primary", onclick: add }, seen.already_imported ? "Open it in review" : "Add to review"));
}
