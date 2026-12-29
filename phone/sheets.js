// Panels for adding and changing things.

import { FORMATS, KINDS, OUTCOMES, STATUS, UNITS, at, fold, newEntry, newTitle, place, readNumber, setStatus, webLink } from "./model.js";
import { commit, moveTo, removeEntry, removeTitle, state, titles } from "./store.js";
import { DEMO } from "./demo.js";
import { attempt, chips, drafts, field, form, h, options, sheet, toast } from "./ui.js";

const number = (value, label) => h("input", { inputmode: "decimal", autocomplete: "off", value: value ?? "", placeholder: "–", "aria-label": label });
function read(input, what) {
  const n = readNumber(input.value);
  if (n === undefined) throw new Error(`${what} must be a number, such as 12 or 12.5.`);
  return n;
}

// Progress

export function progressSheet(title) {
  const units = [title.unit, ...["volume", "chapter", "page"].filter((u) => u !== title.unit && !(title.format === "serial" && u === "page"))];
  const inputs = Object.fromEntries(units.map((u) => [u, number(title.position[u], `Last ${u} finished`)]));
  const main = inputs[title.unit];
  const nudge = (by) => () => { const now = readNumber(main.value) ?? 0; main.value = Math.max(0, by > 0 ? Math.floor(now) + 1 : Math.ceil(now) - 1); note(); };
  const back = h("p", { class: "hint", role: "status" });
  const note = () => { const n = readNumber(main.value); back.textContent = n !== undefined && (n ?? 0) < at(title) ? "Lower than before. This corrects your position and does not count as reading." : ""; };
  main.addEventListener("input", note);
  const length = number(title.length, title.ongoing ? "Latest released" : "Total");
  sheet(title.title, (close) => form("Save", async () => {
    const to = Object.fromEntries(units.map((u) => [u, read(inputs[u], UNITS[u][0][0].toUpperCase() + UNITS[u][0].slice(1))]));
    const total = read(length, title.ongoing ? "The latest release" : "The total");
    const undo = await moveTo(title.id, () => to, { length: total });
    close();
    moved(title.id, undo);
  },
  h("div", { class: "stepper" }, h("button", { type: "button", "aria-label": "One less", onclick: nudge(-1) }, "−"),
    h("label", {}, main, h("span", {}, `last ${title.unit} finished`)), h("button", { type: "button", "aria-label": "One more", onclick: nudge(1) }, "+")),
  back,
  h("div", { class: "trio" }, units.slice(1).map((u) => field(UNITS[u][0][0].toUpperCase() + UNITS[u][0].slice(1), inputs[u])),
    field(title.ongoing ? "Latest released" : `Total ${UNITS[title.unit][1]}`, length))));
}

export function moved(id, undo) {
  const title = state.titles.get(id), where = place(title.position, title.unit);
  if (!title.ongoing && title.length && at(title) >= title.length && title.status !== "completed") {
    toast(`${where}. That is the end.`, "Mark completed", async () => { await commit({ titles: [setStatus(state.titles.get(id), "completed", new Date())] }); });
  } else toast(where, "Undo", undo);
}

// Titles

async function shrink(file) {
  const picture = await createImageBitmap(file).catch(() => { throw new Error("That picture could not be read."); });
  const scale = Math.min(1, 400 / picture.width, 600 / picture.height), canvas = h("canvas", { width: Math.round(picture.width * scale), height: Math.round(picture.height * scale) });
  canvas.getContext("2d").drawImage(picture, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL("image/jpeg", 0.8);
}

export function titleSheet(title, done = () => {}) {
  const now = { format: title?.format ?? "serial", status: title?.status ?? "reading", unit: title?.unit ?? "chapter", cover: title?.cover ?? "" };
  let touched = false;
  // Two copies of one story are hard to put together later.
  const same = () => { const typed = fold(name.value.trim()), t = typed && titles().find((x) => x.id !== title?.id && x.id !== DEMO && fold(x.title) === typed); twin.textContent = t ? `You already have ${t.title}, ${STATUS[t.status].toLowerCase()}, at ${place(t.position, t.unit)}.` : ""; twin.hidden = !t; };
  const name = h("input", { autocomplete: "off", autocapitalize: "words", maxlength: 500, value: title?.title }), twin = h("p", { class: "hint", role: "status" }), author = h("input", { maxlength: 500, autocomplete: "off", autocapitalize: "words", value: title?.author });
  const link = h("input", { type: "url", inputmode: "url", autocomplete: "off", autocapitalize: "none", placeholder: "Where you read it", value: title?.link });
  const position = number(null, "Position"), length = number(title?.length, "Length"), ongoing = h("input", { type: "checkbox", checked: title?.ongoing ?? true });
  const unit = h("select", { onchange: () => { now.unit = unit.value; label(); } }, options({ chapter: "Chapters", volume: "Volumes", page: "Pages" }, now.unit));
  const positionField = field("", position), lengthField = field("", length);
  const label = () => {
    positionField.firstChild.textContent = `Last ${now.unit} finished`;
    lengthField.firstChild.textContent = ongoing.checked ? `Latest ${now.unit} released` : `Total ${UNITS[now.unit][1]}`;
  };
  ongoing.addEventListener("change", label);
  const preview = h("span", {});
  const file = h("input", { type: "file", accept: "image/*", class: "sr", id: "cover-file", onchange: () => attempt(async () => { if (file.files[0]) { now.cover = await shrink(file.files[0]); touched = true; show(); } }) });
  const show = () => preview.replaceChildren(...(now.cover ? [h("img", { src: now.cover, alt: "Cover" }), h("button", { type: "button", onclick: () => { now.cover = ""; touched = true; show(); } }, "Remove")] : []));
  show(); label(); same();
  name.addEventListener("input", same);

  sheet(title ? "Edit title" : "Add a title", (close) => {
    const body = form(title ? "Save" : "Add", async () => {
      if (!name.value.trim()) throw new Error("Give it a title.");
      const total = read(length, "The length"), stamp = new Date();
      const fields = { title: name.value.trim(), author: author.value.trim(), format: now.format, unit: now.unit, ongoing: ongoing.checked, length: total, link: webLink(link.value), cover: now.cover };
      if (title) { const { unsure, ...now } = state.titles.get(title.id); await commit({ titles: [{ ...now, ...fields, updatedAt: stamp.toISOString() }] }); }
      else {
        const made = newTitle({ ...fields, status: now.status, position: { volume: null, chapter: null, page: null, [now.unit]: read(position, "Your position") } }, stamp);
        await commit({ titles: [made] });  // Something completed before today gets no finishing date.
        done(made.id);
      }
      close();
    },
    field("Title", name), twin,
    chips("Format", Object.fromEntries(Object.entries(FORMATS).map(([k, f]) => [k, f.name])), now.format, (k) => {
      now.format = k; ongoing.checked = FORMATS[k].ongoing; unit.value = now.unit = FORMATS[k].unit; label();
    }),
    h("div", { class: "trio" }, !title && positionField, lengthField),
    !title && h("p", { class: "hint" }, "Already part-way? Type where you are. What came before is not counted as reading today."),
    field("Link", link, "One tap opens it. Nothing is fetched from it."),
    !title && h("div", { class: "field" }, h("span", { class: "label" }, "Status"), chips("Status", STATUS, now.status, (k) => { now.status = k; })),
    h("details", { open: Boolean(title) }, h("summary", {}, "Author, cover and more"), h("div", { class: "stack" }, field("Author", author),
    h("div", { class: "duo" }, field("Track by", unit), h("label", { class: "switch" }, h("span", {}, "Still being released"), ongoing)), title?.unsure && h("p", { class: "warn" }, "Format and release status were not checked when this was added. Saving confirms what you see here."),
    h("div", { class: "cover-row" }, preview, h("label", { class: "button", for: "cover-file" }, now.cover ? "Change cover" : "Add a cover"), file))),
    title && h("button", { type: "button", class: "danger", onclick: () => { close(); removeSheet(title); } }, "Delete this title"));
    body.addEventListener("input", () => { touched = true; });
    return body;
  }, () => touched);
}

function removeSheet(title) {
  sheet(`Delete ${title.title}?`, (close) => form("Delete", async () => {
    const undo = await removeTitle(title.id);
    close();
    location.hash = "#/library";
    toast(`Deleted ${title.title}.`, "Undo", undo);
  }, h("p", {}, "Its history, journal entries, codex and discussions go with it. To keep them, mark it dropped or completed instead.")));
}

// Journal

export function entrySheet({ entry, titleId = null, kind = "thought" }) {
  const key = entry?.id ?? `new:${titleId ?? "any"}`, draft = drafts.get(key) ?? {};
  const now = { kind: draft.kind ?? entry?.kind ?? kind, titleId: draft.titleId ?? entry?.titleId ?? titleId, rating: draft.rating ?? entry?.rating ?? null, outcome: entry?.outcome ?? "open" };
  const body = h("textarea", { rows: 7, "aria-label": "Entry", placeholder: "What stayed with you?", value: draft.body ?? entry?.body });
  const keep = () => drafts.set(key, body.value.trim() || now.rating ? { ...now, body: body.value } : null);
  body.addEventListener("input", keep);
  const about = h("select", { onchange: () => { now.titleId = about.value || null; spot(); keep(); } }, h("option", { value: "" }, "No title"),
    titles().sort((a, b) => a.title.localeCompare(b.title)).map((t) => h("option", { value: t.id, selected: t.id === now.titleId }, t.title)));
  const where = number(null, "Written at"), whereField = field("", where), extra = h("div", {});
  const spot = () => {
    const t = state.titles.get(now.titleId), same = entry && entry.titleId === now.titleId && entry.position, unit = same ? entry.unit : t?.unit;
    whereField.hidden = !t;
    if (!t) return;
    whereField.firstChild.textContent = `At ${unit}`;
    where.value = (same ? entry.position[unit] : at(t) || null) ?? "";
    where.dataset.unit = unit;
  };
  const more = () => extra.replaceChildren(...(now.kind === "review" ? [h("div", { class: "field" }, h("span", { class: "label" }, "Rating"),
    chips("Rating", { 1: "1", 2: "2", 3: "3", 4: "4", 5: "5" }, String(now.rating), (n) => { now.rating = Number(n); keep(); }))]
    : now.kind === "theory" && entry ? [h("div", { class: "field" }, h("span", { class: "label" }, "How did it turn out?"), chips("Outcome", OUTCOMES, now.outcome, (o) => { now.outcome = o; }))] : []));
  spot(); more();
  sheet(entry ? "Edit entry" : "New entry", (close) => form("Save", async () => {
    if (!body.value.trim() && !(now.kind === "review" && now.rating)) throw new Error("Write something first.");
    const t = state.titles.get(now.titleId), unit = t ? where.dataset.unit : null, base = entry?.titleId === now.titleId ? entry.position : t?.position;
    const fields = { titleId: t?.id ?? null, kind: now.kind, body: body.value.trim(), unit, position: t ? { ...base, [unit]: read(where, "The position") } : null,
      rating: now.kind === "review" ? now.rating : null, outcome: now.kind === "theory" ? now.outcome : null };
    await commit({ journal: [entry ? { ...entry, ...fields, updatedAt: new Date().toISOString() } : newEntry(fields, new Date())] });
    drafts.set(key, null);
    close();
    toast("Saved.");
  },
  chips("Kind", KINDS, now.kind, (k) => { now.kind = k; more(); keep(); }), body, extra,
  h("div", { class: "duo" }, field("About", about), whereField),
  entry && h("button", { type: "button", class: "danger", onclick: () => attempt(async () => { const undo = await removeEntry(entry.id); drafts.set(key, null); close(); toast("Deleted.", "Undo", undo); }) }, "Delete entry")));
}
