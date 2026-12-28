// "Where was I?" Answered from the reader's own records, at once and without a connection.

import { codex, prepare } from "./codex.js";
import { codexLink } from "./codexviews.js";
import { gist, refresher } from "./knowledge.js";
import { ago, place } from "./model.js";
import { journal, sessions, state } from "./store.js";
import { line } from "./talk.js";
import { askSheet } from "./talksheets.js";
import { attempt, h, sheet } from "./ui.js";

export const recapSheet = (id) => attempt(async () => {
  await prepare(id);
  const title = state.titles.get(id), known = codex(id), { view, unit } = known;
  if (known.broken) throw new Error("The story records cannot be read. Open the codex to see what to do.");
  const now = refresher(view, unit), at = (n) => (n === 0 ? "Before the start" : place({ [unit]: n }, unit)), notes = journal(id).filter((e) => e.body).slice(0, 2), last = sessions(id).filter((s) => !s.setup).map((s) => s.endedAt).sort().at(-1);
  const part = (name, items) => items.length > 0 && h("section", {}, h("h2", {}, name), h("ul", { class: "log" }, items.map((i) => h("li", {}, i))));
  const link = (e, words) => h("span", {}, h("a", { href: codexLink(id, e.id) }, e.name), words && h("small", { class: "clip" }, words));
  const parts = [part("What you wrote last", notes.map((e) => h("span", {}, h("span", { class: "words clip" }, e.body), h("small", {}, [e.position && place({ [e.unit]: e.position[e.unit] }, e.unit), ago(e.createdAt, new Date())].filter(Boolean).join(" · "))))),
    ...now.developments.slice(0, 2).map((d) => part(at(d.chapter), d.records.slice(0, 5).map((a) => h("span", {}, line(view, a))))),
    part("Open mysteries", now.mysteries.slice(0, 3).map((e) => link(e, gist(e)?.value))), part("Who matters now", now.characters.slice(0, 4).map((e) => link(e, gist(e)?.value)))].filter(Boolean);
  sheet("Where was I?", (close) => h("div", { class: "stack" },
    h("p", { class: "hint" }, `${title.title}, ${place(title.position, title.unit)}.${last ? ` Last read ${ago(last, new Date())}.` : ""}`),
    parts.length ? parts : h("p", {}, "You have not written anything down about this story yet, so there is nothing to recall here. An assistant can help only as far as it knows the story, and may spoil it."),
    h("div", { class: "pair" }, h("button", { onclick: () => { close(); askSheet(id, known, { topic: "refresh" }); } }, "Ask an assistant"),
      title.link && h("a", { class: "button primary", href: title.link, target: "_blank", rel: "noopener noreferrer" }, "Read ↗"))));
});
export const discussChapter = (id) => attempt(async () => {
  await prepare(id);
  const known = codex(id);
  if (known.broken) throw new Error("The story records cannot be read.");
  askSheet(id, known, { topic: "chapter" });
});
