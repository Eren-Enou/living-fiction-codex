// Panels for describing a story, saying what the reader likes, and finding the next one. Nothing here sends anything.

import { LENGTHS, OPEN, PARTS, RATED, RELEASED, SIZES, describeFilter, discoveryRequest, material, readIdeas } from "./discover.js";
import { FORMATS, STATUS, fold, newTitle, webLink } from "./model.js";
import { commit, journal, setReason, setTags, setTaste, state, titles } from "./store.js";
import { EVENTS, LONGEST, PLURAL, STANCES, TAGS, WHY, addTag, because, hints, known as inUse, profile, reason, suggest, tagKey, vocabulary, withDetails, withReason } from "./taste.js";
import { handOver, pasteBox, preview } from "./talksheets.js";
import { entrySheet } from "./sheets.js";
import { attempt, chips, drafts, field, form, h, sheet, toast } from "./ui.js";

export const known = () => profile(titles(), journal(), [...state.tastes.values()]);

// Several of many, as buttons that stay pressed. `chosen` is a Set and is changed in place.
export function toggles(label, choices, chosen, changed = () => {}) {
  return h("div", { class: "tags", role: "group", "aria-label": label }, Object.entries(choices).map(([k, words]) => {
    const button = h("button", { type: "button", "aria-pressed": String(chosen.has(k)), onclick: () => { if (!chosen.delete(k)) chosen.add(k); button.setAttribute("aria-pressed", String(chosen.has(k))); changed(); } }, words);
    return button;
  }));
}

// Describing a story

// Tags being chosen: { element, value(), pending(), settle() }. Used for a story, and wherever tags are typed.
function tagPicker(tags, changed = () => {}) {
  let kind = "genre";
  const input = h("input", { autocomplete: "off", autocapitalize: "sentences", enterkeyhint: "done", maxlength: LONGEST, onkeydown: (e) => { if (e.key === "Enter" && !e.isComposing) { e.preventDefault(); settle(); } } });
  const have = h("div", {}), offers = h("div", {}), error = h("p", { class: "error", role: "alert" }), word = field("", input);
  const add = (name, as = kind) => { try { const u = inUse(titles(), name); tags = addTag(tags, u?.kind ?? as, u?.name ?? name); input.value = ""; error.textContent = ""; changed(); } catch (problem) { error.textContent = problem.message; } draw(); };
  const settle = () => { if (input.value.trim()) add(input.value); return !error.textContent; };
  const draw = () => {
    word.firstChild.textContent = kind === "own" ? "Your own tag, for keeping order" : `Add a ${TAGS[kind].toLowerCase()}`;
    have.replaceChildren(...(tags.length ? [h("div", { class: "tags", role: "group", "aria-label": "Tags of this story" }, tags.map((t) => h("button", { type: "button", "aria-pressed": "true", "aria-label": `Remove ${t.name}`, onclick: () => { tags = tags.filter((x) => x !== t); changed(); draw(); } }, t.name, h("span", { "aria-hidden": "true" }, " ×"))))] : [h("p", { class: "hint" }, "No tags yet.")]));
    const found = suggest(titles(), kind, input.value, tags);
    offers.replaceChildren(...(found.length ? [h("div", { class: "tags", role: "group", "aria-label": "Suggestions" }, found.map((t) => h("button", { type: "button", "aria-label": `Add ${t.name}`, onclick: () => add(t.name, t.kind) }, t.name)))] : []));
  };
  input.addEventListener("input", () => { error.textContent = ""; draw(); });
  draw();
  return { value: () => tags, settle, element: h("div", { class: "stack" }, have, chips("Kind of tag", PLURAL, kind, (k) => { kind = k; draw(); }), h("div", { class: "with" }, word, h("button", { type: "button", onclick: settle }, "Add")), error, offers) };
}

export function tagsSheet(title) {
  let touched = false;
  const picker = tagPicker(title.tags ?? [], () => { touched = true; });
  sheet("What is it like?", (close) => form("Save", async () => {
    if (!picker.settle()) throw new Error("");  // The panel says why, next to the field.
    await setTags(title.id, picker.value());
    close();
    toast("Saved.");
  }, h("p", { class: "hint" }, "All of this is optional. Two or three tags are enough to compare stories."), picker.element), () => touched);
}

export function reasonSheet(title, event) {
  const old = reason(title, event), picks = new Set(old?.picks ?? []), note = h("textarea", { rows: 3, maxlength: 4000, value: old?.note });
  let touched = false;
  note.addEventListener("input", () => { touched = true; });
  sheet(EVENTS[event], (close) => form("Save", async () => { await setReason(title.id, event, [...picks], note.value); close(); toast("Saved."); },
    toggles(EVENTS[event], Object.fromEntries(Object.entries(WHY[event]).map(([k, [words]]) => [k, words])), picks, () => { touched = true; }),
    field("In your own words (optional)", note, "Stays here. It is never part of a text for an assistant.")), () => touched);
}

// The rating is a review, as everywhere. An existing one is changed, not doubled.
export function rate(title) {
  const last = journal(title.id).find((e) => e.kind === "review" && e.rating);
  entrySheet(last ? { entry: last } : { titleId: title.id, kind: "review" });
}

// Taste

export function tasteSheet(e) {
  const stance = e.source === "said" ? e.stance : "auto", say = (next) => () => attempt(async () => { panel.close(); toast("Saved.", "Undo", await setTaste(e, next)); });
  const list = (heading, stories) => stories.length > 0 && h("section", {}, h("h3", {}, heading), h("ul", { class: "log" }, stories.map((s) => h("li", {}, h("a", { href: `#/title/${encodeURIComponent(s.id)}` }, s.title), h("span", { class: "hint" }, s.rating ? `${s.rating} of 5` : "Not rated")))));
  const panel = sheet(e.name, () => h("div", { class: "stack" },
    h("p", {}, e.rated ? because(e) : "No story with this tag is rated yet."), hints(e) && h("p", { class: "hint" }, `${hints(e)} That can have many reasons, so it is not counted.`),
    e.differs && h("p", { class: "warn" }, "Your ratings point the other way. What you say counts."),
    h("div", { class: "field" }, h("span", { class: "label" }, "What do you say?"),
      h("div", { class: "stack tight" }, Object.entries({ ...STANCES, ...(stance !== "auto" && { auto: "Go by my ratings again" }) }).map(([k, words]) => h("button", { type: "button", class: "wide", "aria-pressed": String(k === stance), onclick: say(k === "auto" ? null : k) }, words)))),
    list("Enjoyed", e.liked), list("In between", e.between), list("Not enjoyed", e.disliked)));
}

// Saying it directly, without any story.
export function sayTaste() {
  const now = { stance: "like" }, picker = tagPicker([]);
  sheet("Say what you like", (close) => form("Save", async () => {
    if (!picker.settle()) throw new Error("");
    const tags = picker.value().filter((t) => t.kind !== "own"), stamp = new Date().toISOString();
    if (!tags.length) throw new Error("Choose at least one genre, trope or other tag.");
    await commit({ tastes: tags.map((t) => ({ id: tagKey(t.name), name: t.name, kind: t.kind, stance: now.stance, createdAt: state.tastes.get(tagKey(t.name))?.createdAt ?? stamp, updatedAt: stamp })) });
    close();
    toast("Saved.");
  }, chips("What do you say?", { like: STANCES.like, avoid: STANCES.avoid }, now.stance, (k) => { now.stance = k; }), picker.element));
}

// Narrowing down

// `filter` is changed in place. `rating` is left out where nothing is rated yet, as in the planned list.
export function filterSheet(filter, changed, among, { rating = true } = {}) {
  const chosen = new Set(filter.tags), tags = vocabulary(among).filter((t, i) => i < 60 || chosen.has(t.key));
  for (const key of chosen) if (!tags.some((t) => t.key === key)) chosen.delete(key);  // No story has it any more.
  const groups = Object.keys(TAGS).map((k) => [k, tags.filter((t) => t.kind === k)]).filter(([, l]) => l.length), now = { ...filter };
  const pick = (label, key, choices, hint) => h("div", { class: "field" }, h("span", { class: "label" }, label), chips(label, choices, now[key], (k) => { now[key] = k; }), hint && h("small", {}, hint));
  sheet("Filter", (close) => {
    const done = (next) => { Object.assign(filter, next); close(); changed(); };
    return h("div", { class: "stack" },
      groups.length ? [groups.map(([k, l]) => h("div", { class: "field" }, h("span", { class: "label" }, PLURAL[k]), toggles(PLURAL[k], Object.fromEntries(l.map((t) => [t.key, t.name])), chosen))), h("p", { class: "hint" }, "Stories must have every tag you choose.")]
        : h("p", { class: "hint" }, "Tags you give to stories can be chosen here."),
      pick("Format", "format", { any: "Any", ...Object.fromEntries(Object.entries(FORMATS).map(([k, f]) => [k, f.name])) }), pick("Release", "released", RELEASED),
      pick("Length", "length", LENGTHS, `By the length you entered. Short is up to ${SIZES.chapter[0]} chapters or ${SIZES.page[0]} pages, long is over ${SIZES.chapter[1]} or ${SIZES.page[1]}.`), rating && pick("Your rating", "rating", RATED),
      h("button", { type: "button", class: "primary wide", onclick: () => done({ ...now, tags: [...chosen] }) }, "Show"),
      h("button", { type: "button", class: "wide", onclick: () => done({ ...OPEN, tags: [] }) }, "Clear the filter"));
  });
}
export const filterNames = () => new Map(vocabulary(titles()).map((t) => [t.key, t.name]));
export const filterLine = (filter, clear) => {
  const words = describeFilter(filter, filterNames());
  return words.length > 0 && h("div", { class: "filtered" }, h("span", {}, words.join(", ")), h("button", { class: "text", onclick: () => { Object.assign(filter, { ...OPEN, tags: [] }); clear(); } }, "Clear"));
};

// Asking an assistant for ideas

const START = { liked: true, tastes: true, disliked: false, left: false, have: false, scores: false };
export function requestSheet(filter) {
  const pieces = material(titles(), known()), saved = drafts.get("discovery") ?? {}, on = { ...START, ...saved.on }, out = new Set(saved.out ?? []);
  const wish = h("textarea", { rows: 3, value: saved.wish ?? "", placeholder: "Something finished and hopeful, for a holiday" }), keep = () => drafts.set("discovery", { wish: wish.value, on, out: [...out] });
  const chosen = () => Object.fromEntries(Object.entries(pieces).map(([key, items]) => [key, on[key] ? items.filter((i) => !out.has(`${key}:${i.id}`)) : []]));
  const text = preview(() => discoveryRequest({ chosen: chosen(), scores: on.scores, wish: wish.value, filter, tags: vocabulary(titles()) }));
  wish.addEventListener("input", () => { keep(); text.draw(); });
  const part = (key) => {
    const [name, hint] = PARTS[key], items = pieces[key], box = h("input", { type: "checkbox", checked: on[key] && items.length > 0, disabled: !items.length }), count = h("small", {});
    const tell = () => { count.textContent = items.length ? `${hint}. ${on[key] ? items.filter((i) => !out.has(`${key}:${i.id}`)).length : 0} of ${items.length} included` : "Nothing recorded"; };
    const change = () => { tell(); keep(); text.draw(); };
    box.addEventListener("change", () => { on[key] = box.checked; change(); });
    tell();
    return h("div", {}, h("label", { class: "switch" }, h("span", {}, name, count), box), items.length > 0 && h("details", {}, h("summary", {}, "Choose which"), items.map((i) => {
      const one = h("input", { type: "checkbox", checked: !out.has(`${key}:${i.id}`), onchange: () => { if (one.checked) out.delete(`${key}:${i.id}`); else out.add(`${key}:${i.id}`); change(); } });
      return h("label", { class: "switch" }, h("span", { class: "clip" }, i.name), one);
    })));
  };
  const scores = h("input", { type: "checkbox", checked: on.scores, onchange: () => { on.scores = scores.checked; keep(); text.draw(); } });
  text.draw();
  sheet("Ask an assistant for ideas", (close) => h("div", { class: "stack" }, field("What are you in the mood for? (optional)", wish),
    h("section", {}, h("h2", {}, "What the text says about you"), Object.keys(PARTS).map(part), h("label", { class: "switch" }, h("span", {}, "The ratings themselves", h("small", {}, "Such as 5 of 5, next to each story")), scores)),
    h("p", { class: "hint" }, "Your journal, reviews, notes, personal tags and place in a story are never included. What you copy goes to whoever runs the assistant you choose."), text.element,
    handOver(() => text.text(), async () => null, () => { close(); ideasSheet(); }, "")), () => text.changed());
}

// Adding what somebody recommended

export function ideaSheet() {
  const input = (more) => h("input", { autocomplete: "off", autocapitalize: "words", maxlength: 500, ...more }), name = input(), author = input(), link = input({ type: "url", inputmode: "url", autocapitalize: "none", placeholder: "Where you could read it" }), note = h("textarea", { rows: 2, maxlength: 4000 });
  const twin = h("p", { class: "hint", role: "status" }), picks = new Set(["friend"]), have = () => titles().find((t) => fold(t.title) === fold(name.value.trim())), same = () => { const t = name.value.trim() && have(); twin.hidden = !t; twin.textContent = t ? `You already have ${t.title}, ${STATUS[t.status].toLowerCase()}.` : ""; };
  name.addEventListener("input", same); same();
  let format = "serial", released = "unsure", added = 0;
  const count = h("p", { class: "hint", role: "status" });
  sheet("Add an idea", (close) => h("div", { class: "stack" }, form("Add to planned", async () => {
    if (!name.value.trim()) throw new Error("Give it a title.");
    const made = newTitle({ title: name.value.trim(), author: author.value.trim(), link: webLink(link.value), format, unit: FORMATS[format].unit, ongoing: released === "unsure" ? FORMATS[format].ongoing : released === "ongoing", ...(released === "unsure" && { unsure: true }), status: "planned" }, new Date());
    await commit({ titles: [withReason(made, "start", [...picks], note.value, new Date())] });
    count.textContent = `${++added} added. Add another, or close this.`;
    for (const x of [name, author, link, note]) x.value = "";
    same(); name.focus();
  }, field("Title", name), twin, field("Author (optional)", author), chips("Format", Object.fromEntries(Object.entries(FORMATS).map(([k, f]) => [k, f.name])), format, (k) => { format = k; }), chips("Release", { unsure: "Not sure", complete: RELEASED.complete, ongoing: RELEASED.ongoing }, released, (k) => { released = k; }),
  h("div", { class: "field" }, h("span", { class: "label" }, "Why it interests you"), toggles("Why it interests you", Object.fromEntries(Object.entries(WHY.start).map(([k, [words]]) => [k, words])), picks)), field("Note (optional)", note), field("Link (optional)", link)), count,
  h("button", { type: "button", class: "wide", onclick: () => { close(); ideasSheet(); } }, "Paste an assistant's list")), () => Boolean(name.value.trim()));
}

export function ideasSheet() {
  const box = pasteBox("ideas", "The assistant's answer"), found = h("div", { class: "stack" });
  sheet("Ideas from an assistant", (close) => {
    const review = () => {
      const ideas = readIdeas(box.area.value, titles());
      if (!ideas.length) throw new Error("No suggestions were found. Each needs a line such as: Title | Author | genre: Fantasy | Why. You can also add one by hand.");
      const wanted = new Set(), tagged = new Set();
      let format = "serial";
      const button = h("button", { type: "button", class: "primary wide", disabled: true, onclick: () => attempt(async () => {
        const now = new Date(), made = [...wanted].map((i) => withReason(withDetails(newTitle({ title: i.title, author: i.author, format, unit: FORMATS[format].unit, ongoing: FORMATS[format].ongoing, unsure: true, status: "planned" }, now), { tags: tagged.has(i) ? i.tags : [] }), "start", ["assistant"], i.why && `The assistant wrote: ${i.why}`, now));
        await commit({ titles: made });
        box.done(); close();
        toast(`Added ${made.length} to planned.`, "Undo", () => commit({}, { titles: made.map((t) => t.id) }));
      }) }, "Add to planned");
      const tell = () => { button.disabled = !wanted.size; button.textContent = wanted.size ? `Add ${wanted.size} to planned` : "Choose what to add"; };
      const tick = (words, set, i, small) => { const one = h("input", { type: "checkbox", onchange: () => { if (one.checked) set.add(i); else set.delete(i); tell(); } }); return h("label", { class: "switch" }, h("span", {}, words, small && h("small", {}, small)), one); };
      found.replaceChildren(h("p", { class: "warn" }, "An assistant wrote these. A title or author can be made up, so look it up before you rely on it. Length and release status are not taken over."),
        h("ul", { class: "entries" }, ideas.map((i) => h("li", { class: "card" }, i.have ? h("p", {}, h("strong", {}, i.title), h("small", { class: "line" }, `Already in your library, ${STATUS[i.have.status].toLowerCase()}`)) : [tick(h("strong", {}, i.title), wanted, i, i.author || "No author given"), i.why && h("p", { class: "hint" }, i.why),
          i.tags.length > 0 && tick(h("span", {}, "Keep its tags"), tagged, i, i.tags.map((t) => t.name).join(", "))]))), h("div", { class: "field" }, h("span", { class: "label" }, "What you add is a"), chips("Format", Object.fromEntries(Object.entries(FORMATS).map(([k, f]) => [k, f.name])), format, (k) => { format = k; })), button);
      tell();
    };
    return h("div", { class: "stack" }, form("Show the suggestions", async () => review(), h("p", { class: "hint" }, "Paste the whole answer. Nothing is added until you choose."), box.elements), found);
  }, () => Boolean(box.area.value.trim()));
}
