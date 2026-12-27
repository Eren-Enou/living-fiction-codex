// Small helpers: element builder, API client, toast, and dialog forms.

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

export async function api(method, path, body) {
  const options = { method };
  if (method !== "GET") {
    options.headers = { "Content-Type": "application/json" };
    options.body = JSON.stringify(body ?? {});
  }
  let response;
  try {
    response = await fetch(`/api${path}`, options);
  } catch {
    throw new Error("The Codex server is not responding. Check that it is still running.");
  }
  const data = await response.json().catch(() => null);
  if (!response.ok) {
    throw Object.assign(new Error(data?.error ?? "Something went wrong on the server."), { details: data?.details ?? [] });
  }
  return data;
}

// A failure as an element, listing every detail.
export const explain = (problem) => h("div", {}, h("p", {}, problem.message),
  problem.details?.length > 0 && h("ul", { class: "details" }, problem.details.map((d) => h("li", {}, d))));

// Run an action and report a failure.
export async function attempt(action) {
  try { await action(); } catch (problem) { toast(h("div", {}, explain(problem)), "Dismiss", () => {}); }
}

let toastTimer;
// Messages can name things, so leaving a view clears them, unless keep is set.
export function toast(message, action, run, keep = false) {
  const box = document.getElementById("toast");
  const close = () => box.replaceChildren();
  box.replaceChildren(h("div", { class: "toast" }, message,
    action && h("button", { onclick: () => { close(); run(); } }, action)));
  box.dataset.keep = keep ? "yes" : "";
  clearTimeout(toastTimer);
  toastTimer = setTimeout(close, action ? 10000 : 4000);
}
toast.clear = () => {
  const box = document.getElementById("toast");
  if (!box.dataset.keep) box.replaceChildren();
};

// fields: {name, label, type, value, options, required, hint, when(values), suggestions}
export function openForm({ title, intro, fields, submit = "Save", onsubmit, extra }) {
  const inputs = {};
  const rows = [];
  const error = h("div", { class: "form-error", role: "alert" });

  const values = () => Object.fromEntries(fields.map(({ name, type }) => {
    const raw = inputs[name].value;
    return [name, type === "number" ? (raw === "" ? null : Number(raw)) : raw];
  }));
  const refresh = () => rows.forEach(({ row, field }) => {
    row.hidden = field.when ? !field.when(values()) : false;
    inputs[field.name].disabled = row.hidden;
  });

  for (const field of fields) {
    const id = `field-${field.name}`;
    const common = { id, name: field.name, required: field.required, oninput: refresh };
    let input;
    if (field.type === "select") {
      input = h("select", common, field.options.map((o) =>
        o.group ? h("optgroup", { label: o.group }, o.options.map(([v, l]) => h("option", { value: v }, l)))
          : h("option", { value: o[0] }, o[1])));
    } else if (field.type === "textarea") {
      input = h("textarea", { ...common, rows: field.rows ?? 3 });
    } else {
      input = h("input", { ...common, type: field.type ?? "text", min: field.min, step: field.type === "number" ? 1 : null,
        list: field.suggestions && `${id}-list`, autocomplete: "off" });
    }
    if (field.value !== undefined && field.value !== null) input.value = field.value;
    inputs[field.name] = input;
    const row = h("div", { class: "field" },
      h("label", { for: id }, field.label), input,
      field.suggestions && h("datalist", { id: `${id}-list` }, field.suggestions.map((s) => h("option", { value: s }))),
      field.hint && h("small", {}, field.hint));
    rows.push({ row, field });
  }

  const close = () => { dialog.close(); dialog.remove(); };
  const button = h("button", { class: "primary", type: "submit" }, submit);
  const dialog = h("dialog", { "aria-labelledby": "dialog-title" },
    h("form", {
      onsubmit: async (event) => {
        event.preventDefault();
        error.replaceChildren();
        button.disabled = true;
        const active = new Set(rows.filter((r) => !r.row.hidden).map((r) => r.field.name));
        try {
          await onsubmit(Object.fromEntries(Object.entries(values()).filter(([k]) => active.has(k))));
          close();
        } catch (problem) {
          error.replaceChildren(explain(problem));
        } finally {
          button.disabled = false;
        }
      },
    },
    h("h2", { id: "dialog-title" }, title), intro && h("p", { class: "muted" }, intro),
    rows.map((r) => r.row), error,
    h("div", { class: "form-actions" }, extra?.(close), h("span", { class: "grow" }),
      h("button", { type: "button", onclick: close }, "Cancel"), button)));
  dialog.addEventListener("close", () => dialog.remove());
  // Inside the world frame, so the dialog takes that world's colour.
  (document.querySelector(".world") ?? document.body).append(dialog);
  refresh();
  dialog.showModal();
}

export function ago(timestamp) {
  if (!timestamp) return "never";
  const days = Math.floor((Date.now() - new Date(timestamp)) / 86400000);
  if (days < 1) return "today";
  const format = new Intl.RelativeTimeFormat("en", { numeric: "auto" });
  if (days < 14) return format.format(-days, "day");
  if (days < 60) return format.format(-Math.round(days / 7), "week");
  if (days < 700) return format.format(-Math.round(days / 30.4), "month");
  return format.format(-Math.round(days / 365), "year");
}
