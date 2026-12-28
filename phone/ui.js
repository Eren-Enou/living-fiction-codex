// Elements, icons, sheets and messages.

export function h(tag, props = {}, ...children) {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(props ?? {})) {
    if (value === null || value === undefined || value === false) continue;
    if (key.startsWith("on")) el.addEventListener(key.slice(2), value);
    else if (key === "class") el.className = value;
    else if (key === "value") el.value = value;
    else el.setAttribute(key, value === true ? "" : value);
  }
  // Text always goes through text nodes, so stored content cannot inject markup.
  el.append(...children.flat(Infinity).filter((c) => c !== null && c !== undefined && c !== false));
  return el;
}

const PATHS = {
  now: "M4 5.5A2.5 2.5 0 0 1 6.5 3H18a2 2 0 0 1 2 2v15H6.5A2.5 2.5 0 0 1 4 17.5zM4 17.5A2.5 2.5 0 0 1 6.5 15H20M13 3v7l2-1.6L17 10V3",
  library: "M4 4h4v16H4zM8 6h4v14H8zM13.4 6.3l3.9-1 3.6 13.9-3.9 1z",
  journal: "M14.5 5.5l4 4M4 20l1-5L16.5 3.5a1.4 1.4 0 0 1 2 0l2 2a1.4 1.4 0 0 1 0 2L9 19z",
  history: "M4 6h16v14H4zM4 10h16M8 3v4M16 3v4M8 14h2M14 14h2",
  settings: "M4 7h9M17 7h3M4 17h3M11 17h9M15 5v4M9 15v4",
  add: "M12 5v14M5 12h14", back: "M15 5l-7 7 7 7", close: "M6 6l12 12M18 6L6 18",
};
export function icon(name) {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg"), path = document.createElementNS("http://www.w3.org/2000/svg", "path");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("aria-hidden", "true");
  path.setAttribute("d", PATHS[name]);
  svg.append(path);
  return svg;
}

let timer;
export function toast(message, action, run) {
  const box = document.getElementById("toast");
  (document.querySelector("dialog[open]") ?? document.body).append(box);  // An open panel covers everything outside it.
  const close = () => box.replaceChildren();
  box.replaceChildren(h("div", { class: "toast" }, h("span", {}, message), action && h("button", { onclick: () => { close(); attempt(run); } }, action)));
  clearTimeout(timer);
  timer = setTimeout(close, action ? 8000 : 3500);
}

export async function attempt(work) {
  try { return await work(); } catch (problem) { toast(problem.message); return undefined; }
}

// A panel that rises from the bottom. `content(close)` returns its elements. `keep()` says whether to stay open on a stray tap.
export function sheet(title, content, keep = () => false) {
  // Done at once: a page that is not being drawn, as when the reader switches apps, gets its close event late.
  const tidy = () => { if (!dialog.isConnected) return; view?.removeEventListener("resize", lift); if (dialog.querySelector("#toast")) document.body.append(document.getElementById("toast")); dialog.remove(); document.documentElement.classList.toggle("held", !!document.querySelector("dialog[open]")); };
  const close = () => { dialog.close(); tidy(); };
  // The iOS keyboard covers the page instead of shrinking it, so the panel moves up by its height.
  const view = window.visualViewport;
  const lift = () => {
    const keyboard = Math.max(0, innerHeight - view.height - view.offsetTop);
    dialog.style.marginBottom = keyboard > 60 ? `${keyboard}px` : "";
    dialog.style.maxHeight = keyboard > 60 ? `${view.height - 12}px` : "";
  };
  const dialog = h("dialog", { class: "sheet", "aria-labelledby": "sheet-title",
    onclick: (e) => { if (e.target === dialog && !keep()) close(); }, onclose: tidy },
  h("div", { class: "sheet-body" }, h("header", {}, h("h2", { id: "sheet-title", tabindex: "-1" }, title), h("button", { class: "round", type: "button", "aria-label": "Close", onclick: close }, icon("close"))), content(close)));
  document.body.append(dialog);
  view?.addEventListener("resize", lift);
  document.documentElement.classList.add("held");
  dialog.showModal();
  // Without this, iOS opens the keyboard over a panel the reader has not seen yet.
  dialog.querySelector("h2").focus({ preventScroll: true });
  return dialog;
}

export const field = (label, control, hint) => {
  control.id ||= `f-${Math.random().toString(36).slice(2)}`;
  return h("div", { class: "field" }, h("label", { for: control.id }, label), control, hint && h("small", {}, hint));
};

export const options = (choices, chosen) => Object.entries(choices).map(([k, l]) => h("option", { value: k, selected: k === chosen }, l));

// One choice out of a few, as a row of buttons.
export function chips(label, choices, chosen, pick) {
  const row = h("div", { class: "chips", role: "group", "aria-label": label });
  const draw = (now) => row.replaceChildren(...Object.entries(choices).map(([k, l]) => h("button", { type: "button", "aria-pressed": String(k === now), onclick: () => { draw(k); pick(k); } }, l)));
  draw(chosen);
  return row;
}

export function form(submit, save, ...content) {
  const error = h("p", { class: "error", role: "alert" }), button = h("button", { class: "primary wide", type: "submit" }, submit);
  return h("form", { novalidate: true, onsubmit: async (e) => {
    e.preventDefault();
    error.textContent = "";
    button.disabled = true;
    try { await save(); } catch (problem) { error.textContent = problem.message; } finally { button.disabled = false; }
  } }, content, error, button);
}

// Text about a story belongs to the point it was written at, so it is not offered while looking further back.
// Gives { value, keep(value) }. `progress` dates a draft from before drafts had a point.
export function draftAt(key, at, progress) {
  const all = () => { const found = drafts.get(key); return Array.isArray(found) ? found : found ? [{ at: progress, value: found }] : []; };
  const mine = all().filter((d) => d.at <= at).sort((a, b) => b.at - a.at)[0];
  return { value: mine?.value ?? null, keep(value) { const rest = all().filter((d) => d.at !== mine?.at && d.at !== at); if (value) rest.push({ at, value }); drafts.set(key, rest.length ? rest : null); } };
}

// Text being written, kept if iOS closes the app.
export const drafts = {
  get: (key) => { try { return JSON.parse(localStorage.getItem(`draft:${key}`)); } catch { return null; } },
  set: (key, value) => { try { if (value) localStorage.setItem(`draft:${key}`, JSON.stringify(value)); else localStorage.removeItem(`draft:${key}`); } catch { /* Full or blocked: the text is still on screen. */ } },
};
