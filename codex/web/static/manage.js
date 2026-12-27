// Corrections and transfers: duplicates, chapter numbers, exporting a world.

import { api, attempt, h, openForm, toast } from "./dom.js";
import { KINDS } from "./forms.js";

const nameOf = (ctx, id) => ctx.world.byId.get(id)?.name ?? "an entry";

export function mergeForm(ctx, entry, duplicate) {
  const options = Object.entries(KINDS).map(([k, [, plural]]) => ({
    group: plural, options: ctx.world.entries.filter((e) => e.kind === k && e.id !== entry.id).map((e) => [e.id, `${e.name} (since ch ${e.introduced_in})`]) }))
    .filter((g) => g.options.length).sort((a, b) => (b.group === KINDS[entry.kind][1]) - (a.group === KINDS[entry.kind][1]));
  if (!options.length) { toast("There is no other entry to merge."); return; }
  openForm({
    title: `Merge a duplicate into ${entry.name}`, submit: "Merge",
    intro: `Use this only if you wrote down the same thing twice. The two become one at every chapter, including earlier ones. If the story reveals later that they are the same, use “Reveal identity” instead, so the past stays as you knew it. No record is lost, and you can separate them again.`,
    fields: [{ name: "duplicate_id", label: `Which entry is also ${entry.name}?`, type: "select", options, value: duplicate ?? options[0].options[0][0] }],
    onsubmit: async ({ duplicate_id: id }) => {
      await api("POST", `/fictions/${ctx.fiction.id}/entries/${entry.id}/merge`, { duplicate_id: Number(id) });
      toast("Merged.", "Undo", () => separate(ctx, Number(id)));
      const here = ctx.href("codex", entry.id);
      ctx.visit(here);
    },
  });
}

export const separate = (ctx, id) => attempt(async () => {
  await api("POST", `/fictions/${ctx.fiction.id}/entries/${id}/separate`);
  toast("Separated. Both entries are as they were.");
  ctx.reload();
});

export function duplicatesView(ctx) {
  const box = h("div", {}, h("p", { class: "muted" }, "Looking…"));
  const { chapter } = ctx.world;
  api("GET", `/fictions/${ctx.fiction.id}/duplicates?chapter=${chapter}`).then(({ pairs }) => {
    box.replaceChildren(pairs.length ? h("ul", { class: "records" }, pairs.map(({ a, b, reason }) => {
      const [first, second] = [ctx.world.byId.get(a), ctx.world.byId.get(b)].sort((x, y) => y.records - x.records);
      const link = (e) => [h("a", { href: ctx.href("codex", e.id) }, e.name), h("span", { class: "muted" }, ` since ch ${e.introduced_in}`)];
      return h("li", { class: "record" }, h("div", {}, link(first), " and ", link(second), h("p", { class: "muted" }, `${KINDS[first.kind][0]}. ${reason}`)),
        h("button", { "aria-label": `Merge ${second.name} into ${first.name}`, onclick: () => mergeForm(ctx, first, second.id) }, "Merge…"));
    })) : h("p", { class: "empty" }, "No entries look alike."));
  }).catch((problem) => box.replaceChildren(h("p", { class: "form-error" }, problem.message)));
  return h("div", {}, h("p", {}, h("a", { href: ctx.href("codex") }, "← All entries")),
    h("header", { class: "page-head" }, h("h1", {}, "Possible duplicates"),
      h("p", { class: "muted" }, "Entries of one kind with similar names. Many are different on purpose, so check before merging.")), box);
}

export function duplicateNote(ctx, entry) {
  return entry.duplicates.length > 0 && h("div", { class: "notice" }, entry.duplicates.map((d) => {
    const own = entry.history.find((a) => a.kind === "name" && a.subject_id === d.entry_id && a.from_duplicate && a.known_from === d.introduced_in);
    return h("p", {}, `A duplicate${own ? `, ${own.value},` : ""} first met in chapter ${d.introduced_in} was merged into ${nameOf(ctx, d.entry_id)}. `,
      h("button", { onclick: () => separate(ctx, d.id) }, "Separate"));
  }));
}

export function renumberForm(ctx, at) {
  const now = ctx.fiction.current_chapter;
  openForm({
    title: "Change chapter numbers", submit: "Change numbers",
    intro: "For when the author adds, removes or joins chapters. Everything dated to later chapters moves along: knowledge, notes, proposals, imports and your progress. A backup is made first.",
    fields: [
      { name: "action", label: "What changed", type: "select", options: [["insert", "Chapters were added"], ["remove", "A chapter was removed, or joined to the one before it"]] },
      { name: "at", label: "Chapter number", type: "number", min: 1, required: true, value: Math.max(at ?? now, 1), hint: "The first new chapter, or the one that is gone. What you recorded in a removed chapter moves to the one before it." },
      { name: "count", label: "How many were added", type: "number", min: 1, value: 1, required: true, when: (v) => v.action === "insert" },
    ],
    onsubmit: async (data) => {
      await api("POST", `/fictions/${ctx.fiction.id}/renumber`, data);
      toast(data.action === "insert" ? `Made room at chapter ${data.at}.` : `Chapter ${data.at} is gone and later ones moved down.`);
      ctx.visit(ctx.latest("chapters"));
    },
  });
}

export function exportForm(ctx) {
  const { chapter } = ctx.world;
  openForm({
    title: "Export this world", submit: "Download",
    intro: "One file that this app can import again, here or on another computer.",
    fields: [
      { name: "contents", label: "What to include", type: "select", options: [["everything", "Everything, with its full history (contains spoilers)"], ["known", `Only what is known by chapter ${chapter}`]] },
      { name: "text", label: "Chapter text", type: "select", options: [["0", "Leave out"], ["1", "Include"]], hint: "Include it only if you may copy it." },
      { name: "notes", label: "Your notes and recaps", type: "select", options: [["1", "Include"], ["0", "Leave out"]] },
    ],
    onsubmit: async (data) => {
      const query = new URLSearchParams({ ...data, chapter });
      h("a", { href: `/api/fictions/${ctx.fiction.id}/export?${query}`, download: "" }).click();
    },
  });
}

export function importWorld(done) {
  const input = h("input", { type: "file", accept: ".json", onchange: () => attempt(async () => {
    const [file] = input.files;
    if (!file) return;
    let world;
    try { world = JSON.parse(await file.text()); } catch { throw new Error("That is not a Codex world file."); }
    const { id } = await api("POST", "/import", { world });
    toast("Imported as a separate story.");
    done(id);
  }) });
  input.click();
}
