// Starting part-way through a story: what the reader knows now, without a history of when it was learned.

import { api, attempt, explain, h, toast } from "./dom.js";
import { developments, drafts } from "./chapter.js";

export function onboardView(ctx) {
  const { fiction, world } = ctx, now = fiction.current_chapter;
  if (!now) {
    return h("div", { class: "blank" }, h("h1", {}, "Nothing to catch up on"),
      h("p", {}, "You have not finished a chapter yet, so your history starts complete."),
      h("a", { class: "button primary", href: ctx.latest("chapters", 1) }, "Log chapter 1"));
  }
  const key = `${fiction.id}:start`, draft = drafts.get(key) ?? {};
  const keep = (field, value) => { draft[field] = value; drafts.set(key, draft); };
  const existing = world.checkpoints.find((c) => c.chapter === now);
  const earlier = Math.max(0, ...world.checkpoints.map((c) => c.chapter).filter((n) => n < now));
  const since = h("input", { id: "start-since", type: "number", min: 1, max: now, value: draft.since ?? existing?.since ?? earlier + 1, oninput: (e) => keep("since", e.target.value) });
  const recap = h("textarea", { id: "start-recap", rows: 10, value: draft.recap ?? existing?.recap ?? "", oninput: (e) => keep("recap", e.target.value) });
  const rows = developments(ctx, now, draft.rows, (value) => keep("rows", value), "Who and what to remember (optional)");
  const error = h("div", { class: "form-error", role: "alert" });

  const save = async (after) => {
    error.replaceChildren();
    try {
      await api("POST", `/fictions/${fiction.id}/checkpoint`, { chapter: now, since: Number(since.value), recap: recap.value, developments: rows.read() });
      drafts.delete(key);
      toast("Saved. You can carry on from here.");
      ctx.visit(after);
    } catch (problem) { error.replaceChildren(explain(problem)); }
  };

  return h("div", { class: "chapter-page" },
    h("header", { class: "page-head" }, h("h1", {}, `What you know by chapter ${now}`),
      h("p", { class: "muted" }, `Write down what you remember. All of it is dated to chapter ${now}, because nobody noted when each part was revealed, and it stays unverified until you check it. From chapter ${now + 1} on, history is recorded chapter by chapter.`)),
    h("form", { class: "chapter-form", onsubmit: (e) => { e.preventDefault(); save(ctx.latest("refresher")); } },
      h("div", { class: "field" }, h("label", { for: "start-recap" }, "The story so far"), recap,
        h("small", {}, "Your own words. It is shown in your refresher, and you can turn it into entries below.")),
      rows.element,
      h("div", { class: "field narrow" }, h("label", { for: "start-since" }, "Covers from chapter"), since),
      error,
      h("div", { class: "row" }, h("button", { class: "primary", type: "submit" }, "Save and open refresher"),
        h("button", { type: "button", onclick: () => save(ctx.latest("chapters", now)) }, "Save and extract from the recap"),
        h("a", { href: ctx.latest("refresher") }, "Skip for now"))),
    h("section", {}, h("h2", {}, "Other ways to catch up"),
      h("p", {}, h("a", { href: ctx.latest("import") }, "Import chapters"), " you already have as text, an EPUB, or a list of titles and links.")),
    world.checkpoints.length > 0 && h("section", {}, h("h2", {}, "Chapters recorded together"),
      h("ul", { class: "records" }, world.checkpoints.map((c) => h("li", { class: "record" }, h("div", {}, `Chapters ${c.since} to ${c.chapter}`),
        h("button", { class: "quiet", onclick: () => attempt(async () => {
          await api("DELETE", `/fictions/${fiction.id}/checkpoint/${c.chapter}`);
          drafts.delete(key);
          ctx.reload();
          toast("Removed the recap. Entries and facts were kept.", "Undo", () => attempt(async () => {
            await api("POST", `/fictions/${fiction.id}/checkpoint`, { chapter: c.chapter, since: c.since, recap: c.recap });
            ctx.reload();
          }));
        }) }, "Remove recap"))))));
}

// Where history is known to be incomplete at the chapter being viewed. fiction.checkpoints holds only numbers.
export function coverage(ctx) {
  const at = ctx.world.chapter;
  const gap = ctx.fiction.checkpoints.find((c) => c.since <= at && at < c.chapter);
  if (gap) return h("p", { class: "notice" }, `Chapters ${gap.since} to ${gap.chapter} were recorded together, so what you learned before chapter ${gap.chapter} is missing here.`);
  const past = ctx.world.checkpoints.at(-1);
  return past && h("p", { class: "notice" }, `Chapters ${past.since} to ${past.chapter} were recorded together. What you learned in them is marked “by ch ${past.chapter}”.`);
}
