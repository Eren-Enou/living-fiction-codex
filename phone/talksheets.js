// Panels for asking an assistant and for keeping what came of it. Nothing here sends anything: the reader copies the
// text, or hands it to an app they pick in the share sheet.

import { answer, ask, codex, discuss } from "./codex.js";
import { LARGE, extractionPrompt } from "./extraction.js";
import { fold, newId, place, readNumber } from "./model.js";
import { commit, journal, state } from "./store.js";
import { TOPICS, aboutOf, discussionPrompt, entriesBy, followPrompt, question, sections } from "./talk.js";
import { attempt, chips, draftAt, drafts, field, form, h, sheet, toast } from "./ui.js";

export const talkLink = (id, discussion) => `#/talk/${encodeURIComponent(id)}${discussion ? `/${encodeURIComponent(discussion)}` : ""}`;
export const reviewLink = (id, batch) => `#/review/${encodeURIComponent(id)}/${encodeURIComponent(batch)}`;
export const WARNING = "An assistant may know this story and can still spoil it. The text asks it not to, but nothing can guarantee that. What you copy goes to whoever runs the assistant you choose.";

// Must be called straight from a tap: iOS allows copying only then.
async function copy(text) {
  try { await navigator.clipboard.writeText(text); return true; } catch { /* Try the older way. */ }
  const area = h("textarea", { class: "sr", readonly: true, value: text });
  (document.querySelector("dialog[open]") ?? document.body).append(area);
  area.select();
  let done = false;
  try { done = document.execCommand("copy"); } catch { /* Then the reader copies it. */ }
  area.remove();
  return done;
}

// Buttons that hand a text over. `keep` stores what it was made from, without waiting for the other app: iOS may close this one.
// `stored` says what the reader keeps when copying is refused or stopped.
export function handOver(text, keep, after, stored = "Your question is saved.") {
  const manual = h("div", { class: "stack", hidden: true });
  const give = (way) => attempt(async () => {
    const kept = keep(), value = text(), going = way(value);  // `keep` refuses before anything is copied.
    kept.catch(() => {}); going.catch(() => {});
    const id = await kept, result = await going.catch((problem) => (problem.name === "AbortError" ? "stopped" : false));
    if (result === false) {
      const area = h("textarea", { rows: 6, readonly: true, "aria-label": "Text to copy", value });
      manual.replaceChildren(h("p", {}, `This browser did not allow copying. Hold the text and choose Select All, then Copy. ${stored}`.trim()), area, h("button", { type: "button", class: "wide", onclick: () => after(id) }, "I copied it"));
      manual.hidden = false;
      area.select();
      return;
    }
    after(id);
    toast(result !== "stopped" ? "Copied." : stored ? "Saved. You can copy it again from here." : "Not sent.");
  });
  return h("div", { class: "stack" }, h("div", { class: "pair" }, h("button", { type: "button", class: "primary", onclick: () => give(copy) }, "Copy"),
    navigator.share && h("button", { type: "button", onclick: () => give(async (v) => { await navigator.share({ text: v }); return true; }) }, "Share…")), manual);
}

const size = (text) => `About ${Math.max(1, Math.round(text.length / 5 / 50) * 50).toLocaleString()} words.${text.length > LARGE ? " That is a lot. Many assistants lose track of texts this long, so leave some out." : ""}`;

// The finished text, which the reader can change before it goes anywhere.
export function preview(build) {
  let edited = false;
  const area = h("textarea", { rows: 12, "aria-label": "The text to copy" }), about = h("p", { class: "hint" }), again = h("button", { type: "button", class: "text", hidden: true, onclick: () => { edited = false; draw(); } }, "Undo my changes to the text");
  const draw = () => { if (!edited) area.value = build(); again.hidden = !edited; about.textContent = size(area.value); };
  area.addEventListener("input", () => { edited = true; draw(); });
  return { draw, text: () => area.value, changed: () => edited, element: h("div", {}, about, h("details", {}, h("summary", {}, "Read or change the text"), area, again)) };
}

// Asking

export function askSheet(id, known, { topic, entry = null, follow = null, words = null, again = null }) {
  const title = state.titles.get(id), { view, unit, at } = known, draft = follow || words !== null || entry ? { value: null, keep() {} } : draftAt(`talk:${id}:${topic}`, at, known.progress), now = { picked: draft.value?.picked ?? {}, about: entry, same: follow !== null };
  const text = h("textarea", { rows: 3, value: words ?? draft.value?.words ?? "", placeholder: (!follow && TOPICS[topic][2]) || "What do you want to ask?" }), list = h("datalist", { id: "talk-names" }, view.entries.map((e) => h("option", { value: e.name })));
  const about = h("input", { autocomplete: "off", autocapitalize: "words", list: "talk-names", value: entry?.name ?? draft.value?.about ?? "" }), parts = h("div", {});
  const names = new Map(view.entries.flatMap((e) => [...e.aliases.map((a) => [fold(a), e]), [fold(e.name), e]]));
  let chosen = [];
  const find = () => { now.about = names.get(fold(about.value.trim())) ?? null; };
  const shown = preview(() => now.same ? followPrompt({ title: title.title, unit, view, words: text.value }) : discussionPrompt({ title: title.title, author: title.author, unit, view, topic, words: text.value, about: now.about, parts: chosen }));
  const keep = () => draft.keep(text.value.trim() || about.value.trim() || Object.keys(now.picked).length ? { words: text.value, about: about.value, picked: now.picked } : null);
  const open = new Set();
  const draw = () => {
    find();
    chosen = sections({ view, unit, topic, words: text.value, about: now.about, journal: journal(id), discussions: known.discussions, follow, picked: now.picked });
    parts.replaceChildren(...chosen.map((s) => {
      const count = h("small", {}), tell = () => { const n = s.items.filter((i) => i.on).length; count.textContent = n ? `${n} of ${s.items.length} included` : "Not included"; all.textContent = n ? "Leave out all" : "Include all"; };
      const boxes = s.items.map((i) => { const box = h("input", { type: "checkbox", checked: i.on, onchange: () => { i.on = now.picked[i.id] = box.checked; tell(); shown.draw(); keep(); } }); return [i, box]; });
      const all = h("button", { type: "button", class: "text", onclick: () => { const on = !s.items.some((i) => i.on); for (const [i, box] of boxes) i.on = now.picked[i.id] = box.checked = on; tell(); shown.draw(); keep(); } });
      tell();
      return h("details", { open: open.has(s.key), ontoggle: (e) => { if (e.target.open) open.add(s.key); else open.delete(s.key); } }, h("summary", {}, h("span", {}, s.label, count)), s.hint && h("p", { class: "hint" }, s.hint), all,
        boxes.map(([i, box]) => h("label", { class: "switch" }, h("span", { class: "clip" }, i.name), box)));
    }));
    shown.draw();
  };
  draw();
  for (const input of [text, about]) input.addEventListener("input", () => { keep(); shown.draw(); });
  text.addEventListener("change", draw);
  about.addEventListener("change", draw);
  about.addEventListener("input", () => { if (names.has(fold(about.value.trim())) || !about.value.trim()) draw(); });
  const aboutField = field("About (optional)", about), whole = h("div", { class: "stack", hidden: now.same }, ["character", "ties", "mysteries", "theories"].includes(topic) || entry ? aboutField : null, list, parts);
  const chat = follow && h("div", { class: "field" }, h("span", { class: "label" }, "Where will you ask?"), chips("Where will you ask?", { same: "Same chat", fresh: "New chat" }, "same", (k) => { now.same = k === "same"; whole.hidden = now.same; shown.draw(); }));
  sheet(follow ? "Ask a follow-up" : TOPICS[topic][0], (close) => h("div", { class: "stack" },
    field(TOPICS[topic][2] && !follow ? "Your question (optional)" : "Your question", text), keepQuestion(topic, text), chat, whole, shown.element, h("p", { class: "hint" }, WARNING),
    handOver(() => shown.text(), () => {
      find();
      if (!question(topic, text.value, now.about) || (follow && !text.value.trim())) throw new Error("Write what you want to ask.");
      return discuss(id, { ...(again && { id: again }), at, kind: "exchange", topic, question: question(topic, text.value, now.about), entry_id: now.about?.id ?? null, ...(!again && { parent: follow }) }).then(({ id: made }) => { draft.keep(null); return made; });
    }, (made) => { close(); location.hash = talkLink(id, made); })), () => text.value.trim() !== "" || shown.changed());
}

// A question can be kept, to ask it again at any time and about any story.
export const presets = () => [...state.presets.values()].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
function keepQuestion(topic, text) {
  const mine = () => presets().find((p) => p.text === text.value.trim()), hint = h("small", {}), button = h("button", { type: "button", class: "text", onclick: () => attempt(async () => {
    const old = mine(), stamp = new Date().toISOString();
    if (old) await commit({}, { presets: [old.id] }); else await commit({ presets: [{ id: newId(), topic, text: text.value.trim(), createdAt: stamp, updatedAt: stamp }] });
    draw();
  }) });
  const draw = () => { button.hidden = !text.value.trim() || text.value.length > 4000; const old = mine(); button.textContent = old ? "Forget this question" : "Keep this question"; hint.hidden = button.hidden; hint.textContent = old ? "Kept. It is offered for every story." : ""; };
  text.addEventListener("input", draw);
  draw();
  return h("div", { class: "keep" }, button, hint);
}

const isPrompt = (text) => /^(I am reading|Going on about) “/.test(text.trim()) || (text.includes("JSON SCHEMA") && text.includes("KNOWN SO FAR"));

// A box to paste into, with a button that does it. iOS then asks once whether to allow it.
export function pasteBox(key, label, value = "") {
  const area = h("textarea", { rows: 9, value: drafts.get(key) ?? value }), keep = () => drafts.set(key, area.value.trim() && area.value !== value ? area.value : null);
  area.addEventListener("input", keep);
  const button = navigator.clipboard?.readText && h("button", { type: "button", class: "wide", onclick: async () => {
    try { const got = await navigator.clipboard.readText(); if (!got.trim()) throw new Error(); area.value = area.value.trim() ? `${area.value.trim()}\n\n${got}` : got; keep(); } catch { toast("Nothing could be pasted. Hold the box and choose Paste."); area.focus(); }
  } }, "Paste");
  return { area, done: () => drafts.set(key, null), elements: [button, field(label, area)] };
}

const pointField = (known, value) => {
  const input = h("input", { inputmode: "decimal", autocomplete: "off", value });
  return { element: (label, hint) => field(label, input, hint), read: () => { const n = readNumber(input.value); if (n === undefined || n === null || n > known.progress) throw new Error(`Choose a ${known.unit} you have already read, up to ${known.progress.toLocaleString()}.`); return n; } };
};

const COPIED = "That is the text you copied from here. Copy the assistant's answer instead.";
// Straight from a tap, since iOS asks then whether to allow it. Gives "" where it is refused.
const clip = async () => { try { return (await navigator.clipboard.readText()).trim(); } catch { return ""; } };

// One tap: what was copied from the assistant is saved. Where that cannot work, the panel opens instead.
export const pasteAnswer = (id, known, d) => attempt(async () => {
  const got = await clip();
  if (!got || isPrompt(got) || drafts.get(`reply:${d.id}`)) { answerSheet(id, known, d); if (got && isPrompt(got)) toast(COPIED); return; }
  toast("Saved.", "Undo", (await discuss(id, { id: d.id, body: got })).undo);
});
export const pasteSuggestions = (id, batch) => attempt(async () => {
  const got = await clip();
  if (!got || isPrompt(got) || drafts.get(`answer:${batch.id}`)) { suggestionsSheet(id, batch); if (got && isPrompt(got)) toast(COPIED); return; }
  try { ignoredParts(await answer(id, batch.id, got)); } catch (problem) { drafts.set(`answer:${batch.id}`, got); suggestionsSheet(id, batch, problem); }
});
const ignoredParts = (ignored) => { if (ignored.length) toast("Some parts of the answer were not understood and were left out."); };

export function answerSheet(id, known, d) {
  const box = pasteBox(`reply:${d.id}`, "The answer", d.body), point = pointField(known, d.at);
  sheet(d.body ? "Edit the answer" : "Paste the answer", (close) => form("Save", async () => {
    if (!box.area.value.trim()) throw new Error("Paste the answer first.");
    if (isPrompt(box.area.value)) throw new Error(COPIED);
    const { undo } = await discuss(id, { id: d.id, body: box.area.value.trim(), at: point.read() });
    box.done(); close(); toast("Saved.", "Undo", undo);
  }, box.elements, known.progress > d.at && point.element(`Belongs to ${known.unit}`, "Move it up if the talk went on to something you read later. Earlier points will not show it.")), () => box.area.value.trim() !== d.body);
}

// The reader's own thoughts, alone or after a discussion.
export function thoughtSheet(id, known, { entry = null, parent = null, before = null, topic = "chapter" }) {
  const key = `thought:${id}:${before?.id ?? parent?.id ?? ""}`, draft = draftAt(key, known.at, known.progress), now = { topic: before?.topic ?? parent?.topic ?? topic }, point = pointField(known, before?.at ?? known.at);
  const text = h("textarea", { rows: 7, placeholder: "What do you make of it?", value: draft.value ?? before?.body ?? "" });
  text.addEventListener("input", () => draft.keep(text.value.trim() ? text.value : null));
  const { open: _, ...topics } = TOPICS;
  sheet(before ? "Edit your thoughts" : "Your thoughts", (close) => form("Save", async () => {
    if (!text.value.trim()) throw new Error("Write something first.");
    const { undo } = await discuss(id, { ...(before ? { id: before.id } : { kind: "reflection", entry_id: entry?.id ?? parent?.entry_id ?? null, parent: parent?.id ?? null }), topic: now.topic, body: text.value.trim(), at: point.read() });
    draft.keep(null); close(); toast("Saved.", "Undo", undo);
  }, field("Thoughts", text), !parent && h("div", { class: "field" }, h("span", { class: "label" }, "About"), chips("About", Object.fromEntries([...Object.entries(topics), ["open", TOPICS.open]].map(([k, [n]]) => [k, n])), now.topic, (k) => { now.topic = k; })),
  point.element(`Written at ${known.unit}`)), () => text.value.trim() !== (before?.body ?? ""));
}

// Suggestions for the codex

export function suggestSheet(id, known, batch = null) {
  const title = state.titles.get(id), point = batch?.at ?? known.at, unit = known.unit, view = codex(id, point).view, draft = batch ? { value: null, keep() {} } : draftAt(`suggest:${id}`, point, known.progress);
  const text = h("textarea", { rows: 7, value: batch?.material ?? draft.value ?? "", placeholder: "What happened, who was there, what did you learn? Rough notes are fine." }), extra = new Set();
  const entries = batch ? [] : entriesBy(journal(id), unit, point).slice(0, 12), material = () => [text.value.trim(), ...entries.filter((e) => extra.has(e.id)).map((e) => `From my journal, ${place({ [unit]: e.position[unit] }, unit)}: ${e.body.trim()}`)].filter(Boolean).join("\n\n");
  let handles = batch?.handles;
  const shown = preview(() => { const made = extractionPrompt({ title: title.title, unit, at: point, view, material: material(), handles }); handles = made.handles; return made.prompt; });
  text.addEventListener("input", () => { draft.keep(text.value.trim() ? text.value : null); shown.draw(); });
  shown.draw();
  sheet("Find things to record", (close) => h("div", { class: "stack" }, h("p", {}, `Write what you remember up to ${place({ [unit]: point }, unit)}. An assistant turns it into suggestions, and you decide on each one.`),
    field("Summary or observations", text),
    entries.length > 0 && h("details", {}, h("summary", {}, "Add from your journal"), entries.map((e) => { const box = h("input", { type: "checkbox", onchange: () => { if (box.checked) extra.add(e.id); else extra.delete(e.id); shown.draw(); } }); return h("label", { class: "switch" }, h("span", { class: "clip" }, e.body), box); })),
    shown.element, h("p", { class: "hint" }, WARNING),
    handOver(() => shown.text(), () => {
      if (!material()) throw new Error("Write a few words about what happened first.");
      return ask(id, { id: batch?.id, at: point, material: material(), handles }).then((made) => { draft.keep(null); return made; });
    }, (made) => { close(); location.hash = reviewLink(id, made); })), () => text.value.trim() !== (batch?.material ?? ""));
}

export function suggestionsSheet(id, batch, failed = null) {
  const box = pasteBox(`answer:${batch.id}`, "The assistant's answer"), problems = h("ul", { class: "bullets" }), first = failed && h("p", { class: "error", role: "alert" }, failed.message);
  const why = (problem) => { first?.remove(); problems.replaceChildren(...(problem.details ?? []).slice(0, 12).map((d) => h("li", {}, d))); };
  if (failed) problems.replaceChildren(...(failed.details ?? []).slice(0, 12).map((d) => h("li", {}, d)));
  sheet("Paste the answer", (close) => form("Check it", async () => {
    problems.replaceChildren();
    if (!box.area.value.trim()) throw new Error("Paste the answer first.");
    if (isPrompt(box.area.value)) throw new Error(COPIED);
    try {
      const ignored = await answer(id, batch.id, box.area.value);
      box.done(); close(); ignoredParts(ignored);
    } catch (problem) { why(problem); throw problem; }
  }, h("p", {}, "Copy the whole answer. Nothing goes into the codex until you accept it."), box.elements, first, problems), () => box.area.value.trim() !== "");
}

export const follow = (id, known, d) => askSheet(id, known, { topic: d.topic, follow: d.id, entry: aboutOf(known.view, d) ?? null, words: "" });
