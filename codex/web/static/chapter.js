// The chapter list, and one page per chapter for recording a session and extracting knowledge.

import { api, attempt, explain, h, openForm, toast } from "./dom.js";
import { FACT_LABELS, KINDS, TIE_LABELS, noteForm, remove } from "./forms.js";
import { proposalGroups } from "./review.js";

export const STATES = { none: "Not processed", review: "To review", done: "Processed" };

// Typed but unsaved work, kept while the reader looks at other pages.
const drafts = new Map();

const stateMark = (state) => h("span", { class: `mark ${state === "done" ? "ok" : state === "review" ? "warn" : ""}` }, STATES[state]);

export function chaptersView(ctx) {
  if (ctx.entryId !== null) return chapterPage(ctx, ctx.entryId);
  const { world, fiction } = ctx;
  const chapters = [...world.chapters].reverse();
  const waiting = chapters.filter((c) => (world.processing.chapters[c.number] ?? "none") === "none" && c.body).length;
  return h("div", {},
    h("header", { class: "page-head" }, h("h1", {}, "Chapters"),
      h("p", { class: "muted" }, `You have read to chapter ${fiction.current_chapter}. Processing is separate: it shows whether a chapter's knowledge is in the codex.`,
        waiting ? ` ${waiting} with text ${waiting === 1 ? "is" : "are"} not processed.` : ""),
      h("div", { class: "row" },
        h("a", { class: "button primary", href: ctx.latest("chapters", fiction.current_chapter + 1) }, `Log chapter ${fiction.current_chapter + 1}`),
        h("button", { onclick: () => openForm({
          title: "Open another chapter", submit: "Open",
          fields: [{ name: "number", label: "Chapter number", type: "number", min: 0, required: true, value: Math.max(fiction.current_chapter, 1) }],
          onsubmit: async ({ number }) => ctx.visit(ctx.latest("chapters", number)),
        }) }, "Open another chapter"))),
    chapters.length ? h("ul", { class: "records" }, chapters.map((c) => h("li", { class: "record" },
      h("span", { class: "ch" }, `ch ${c.number}`),
      h("div", {}, h("a", { href: ctx.href("chapters", c.number) }, c.title || `Chapter ${c.number}`)),
      stateMark(world.processing.chapters[c.number] ?? "none"))))
      : h("p", { class: "empty" }, "No chapters recorded yet."));
}

function chapterPage(ctx, number) {
  const { world, fiction } = ctx;
  const upcoming = number > fiction.current_chapter;
  const back = h("p", {}, h("a", { href: ctx.href("chapters") }, "← All chapters"));
  if (number > world.chapter && (!upcoming || ctx.past)) {
    return h("div", {}, back, h("h1", {}, `Chapter ${number}`),
      h("p", { class: "empty" }, `You are viewing chapter ${world.chapter}. `, h("a", { href: ctx.latest("chapters", number) }, `Go to your latest view to open chapter ${number}`), "."));
  }
  const chapter = world.chapters.find((c) => c.number === number);
  const link = chapter?.source_url || fiction.source_url;
  return h("div", { class: "chapter-page" }, back,
    h("header", { class: "page-head" },
      h("h1", {}, `Chapter ${number}`, chapter?.title && `: ${chapter.title}`),
      h("div", { class: "row" },
        h("span", { class: "mark" }, upcoming ? "Not finished yet" : "Read"),
        !upcoming && stateMark(world.processing.chapters[number] ?? "none"),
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
  const mine = ctx.world.notes.filter((n) => n.chapter === number);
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
function developments(ctx, number, saved, changed) {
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
    element: h("fieldset", {}, h("legend", {}, "What happened (optional)"), list,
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
  const state = ctx.world.processing.chapters[number] ?? "none";
  const hasNotes = ctx.world.notes.some((n) => n.chapter === number);
  const batches = ctx.queue.batches.filter((b) => b.chapter === number);

  const include = h("input", { type: "checkbox" });
  const request = h("div", {});
  const result = h("div", { "aria-live": "polite" });
  const demo = h("span", {});
  const response = h("textarea", { id: "response", rows: 6, value: drafts.get(key) ?? "", spellcheck: "false",
    oninput: (e) => { drafts.set(key, e.target.value); result.replaceChildren(); } });

  const imported = ({ new: fresh, batch_id: id }) => {
    drafts.delete(key);
    toast(fresh ? "Added to the review queue. Nothing is in the codex yet." : "You already imported this, so nothing was added.");
    ctx.visit(ctx.href("review", id));
  };
  if (chapter?.body) {
    api("GET", `${base}/request`).then(({ extractors }) => {
      if (extractors.includes("demo")) demo.append(h("button", { onclick: () => attempt(async () => imported(await api("POST", `${base}/extract`, { extractor: "demo" }))) }, "Run the demo extractor"));
    }).catch(() => {});  // Only decides whether to offer a button.
  }

  return h("section", { class: "extraction" }, h("h2", {}, "Extract knowledge"),
    batches.map((b) => {
      const pending = b.proposals.filter((p) => p.state === "pending").length;
      return h("p", {}, h("a", { href: ctx.href("review", b.id) }, pending ? `Review ${pending} waiting proposal${pending > 1 ? "s" : ""}` : "See the reviewed proposals"), h("span", { class: "muted" }, ` from the ${b.extractor}`));
    }),
    !chapter?.body && !hasNotes ? h("p", { class: "muted" }, "Add chapter text, an excerpt or a note above first.") : h("ol", { class: "steps" },
      h("li", {}, h("h3", {}, "Copy a request"),
        h("p", { class: "muted" }, `It holds this chapter's text and what you knew by chapter ${number}. Nothing is sent until you paste it somewhere yourself.`),
        hasNotes && h("p", {}, h("label", { class: "check" }, include, " Include my notes on this chapter")),
        h("div", { class: "row" }, h("button", { onclick: () => attempt(async () => {
          const { prompt } = await api("GET", `${base}/request${include.checked ? "?notes=1" : ""}`);
          const text = h("textarea", { rows: 8, readonly: true, "aria-label": "Extraction request", value: prompt });
          request.replaceChildren(text);
          try { await navigator.clipboard.writeText(prompt); toast("Copied. Paste it into an assistant you choose."); } catch { text.focus(); text.select(); toast("Press Ctrl+C to copy the selected request."); }
        }) }, "Copy extraction request"), demo), request),
      h("li", {}, h("h3", {}, "Paste the reply"),
        h("label", { for: "response", class: "sr" }, "Reply from the assistant"), response,
        h("div", { class: "row" }, h("button", { onclick: async () => {
          try {
            const seen = await api("POST", `${base}/preview`, { response: response.value });
            result.replaceChildren(preview(ctx, seen, () => attempt(async () => imported(await api("POST", `${base}/import`, { response: response.value })))));
          } catch (problem) { result.replaceChildren(h("div", { class: "form-error" }, explain(problem))); }
        } }, "Check reply")), result)),
    h("p", {}, state !== "review" && !batches.length && h("button", { class: "quiet", onclick: () => attempt(async () => {
      await api("PUT", `${base}`, { processed: state === "none" });
      ctx.reload();
    }) }, state === "none" ? "Nothing to extract: mark as processed" : "Mark as not processed")));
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
