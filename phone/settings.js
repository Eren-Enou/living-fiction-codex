// Appearance, installation, and moving data in and out.

import { STORES, readFile } from "./backup.js";
import { commit, compare, compareWorld, exportAll, exported, journal, unsavedDays } from "./store.js";
import { attempt, chips, form, h, sheet, toast } from "./ui.js";

export const installed = () => navigator.standalone === true || matchMedia("(display-mode: standalone)").matches;
const apple = () => /iPhone|iPad|iPod/.test(navigator.userAgent);
const REMIND = 14;

export function reminders() {
  const days = unsavedDays(new Date()), later = Number(sessionStorage.getItem("later") ?? 0);
  if (apple() && !installed()) {
    return h("div", { class: "notice" }, h("p", {}, h("strong", {}, "Install before you start."), " Tap Share, then Add to Home Screen, and open Codex from there. What you enter in Safari may not carry over."));
  }
  if (days === null || days < REMIND || later) return null;
  return h("div", { class: "notice" }, h("p", {}, `Your library exists only on this phone. It has been ${days} days since you saved a copy.`),
    h("div", { class: "pair" }, h("button", { onclick: exportData }, "Export now"), h("button", { class: "text", onclick: (e) => { sessionStorage.setItem("later", "1"); e.target.closest(".notice").remove(); } }, "Later")));
}

// iOS opens the share sheet only straight after a tap, so the file is made first and shared with a second tap.
export const exportData = () => attempt(async () => {
  const all = await exportAll(), name = `codex-${all.exportedAt.slice(0, 10)}.json`;
  const file = JSON.stringify(all);
  const parts = Object.entries({ titles: all.titles.length, sessions: all.sessions.length, journal: journal().length }).map(([s, n]) => `${n} ${WORDS[s][n === 1 ? 0 : 1]}`);
  fileSheet("Export", file, name, [`One file with everything: ${parts.join(", ")}, your story records and discussions. It is not encrypted, so keep it somewhere private, such as iCloud Drive.`], exported);
});

export function fileSheet(heading, content, name, words, after = async () => {}) {
  const file = new File([content], name, { type: "application/json" });
  sheet(heading, (close) => {
    const done = async () => { await after(); close(); toast("Exported."); };
    const save = () => {
      const url = URL.createObjectURL(file);
      h("a", { href: url, download: name }).click();
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
    };
    // The browser does not say whether the file was kept, so the reader does.
    const kept = h("button", { class: "wide", hidden: true, onclick: () => attempt(done) }, "I have the file");
    const share = navigator.canShare?.({ files: [file] });
    return h("div", { class: "stack" }, words.map((w) => h("p", {}, w)),
      share && h("button", { class: "primary wide", onclick: async () => {
        try { await navigator.share({ files: [file] }); await done(); } catch (problem) { if (problem.name !== "AbortError") toast("Sharing did not work. Try Save as a file."); }
      } }, "Share or save to Files"),
      h("button", { class: share ? "wide" : "primary wide", onclick: () => { save(); kept.hidden = false; } }, "Save as a file"), kept);
  });
}
const WORDS = { titles: ["title", "titles"], sessions: ["reading session", "reading sessions"], journal: ["journal entry", "journal entries"], worlds: ["desktop story", "desktop stories"], knowledge: ["story record", "story records"], discussions: ["discussion", "discussions"], batches: ["list of suggestions", "lists of suggestions"] };
export function importFile() {
  const input = h("input", { type: "file", accept: ".json,application/json", onchange: () => attempt(async () => {
    const [file] = input.files;
    if (!file) return;
    if (file.size > 200_000_000) throw new Error("That file is too large.");
    const { world, records } = readFile(await file.text());
    if (world) return worldSheet(await compareWorld(world));
    const { puts, counts, notes } = await compare(records);
    const total = STORES.reduce((n, s) => n + puts[s].length, 0);
    const line = (s) => {
      const c = counts[s], parts = [c.added && `${c.added} new`, c.updated && `${c.updated} newer than yours`, c.kept && `${c.kept} already here`].filter(Boolean);
      return parts.length > 0 && h("li", {}, `${WORDS[s][1][0].toUpperCase()}${WORDS[s][1].slice(1)}: ${parts.join(", ")}`);
    };
    sheet("Import", (close) => total ? form(`Import ${total}`, async () => { await commit(puts); close(); toast("Imported."); },
      h("p", {}, "The newest version of each record is used. Nothing of yours is removed."), h("ul", { class: "bullets" }, STORES.map(line)), notes.map((n) => h("p", { class: "hint" }, n)))
      : h("p", {}, "Everything in this file is already here."));
  }) });
  input.click();
}

// A desktop story. It says nothing about how much the file holds, because that reaches past the reader's progress.
function worldSheet(plan) {
  const choice = {}, details = h("div", { class: "stack" });
  let result;
  const draw = () => {
    result = plan(choice);
    const { title, isNew, puts, questions: q, notes } = result;
    const ask = (text, key, options, chosen) => h("div", { class: "field" }, h("span", { class: "label" }, text), chips(text, options, chosen, (k) => { choice[key] = key === "join" ? k === "yes" : k; draw(); }));
    details.replaceChildren(...[
      q.join && ask(`You already have ${title.title}.`, "join", { yes: "Add the codex to it", no: "Keep separate" }, choice.join === false ? "no" : "yes"),
      isNew ? h("p", {}, `Adds ${title.title}, read to chapter ${title.position.chapter.toLocaleString()}, with its codex.`) : h("p", {}, `Updates ${title.title}. Nothing you wrote on this phone is replaced.`),
      q.progress && ask(`This phone says chapter ${q.progress.here.toLocaleString()}, the file says ${q.progress.there.toLocaleString()}. The codex shows what is known up to your place.`, "progress",
        { here: `Stay at ${q.progress.here.toLocaleString()}`, file: `Move to ${q.progress.there.toLocaleString()}` }, choice.progress ?? "here"),
      q.records && ask("The file leaves out story records that are kept here.", "records", { here: "Keep the ones here", file: "Use the file" }, choice.records ?? "here"),
      ...notes.map((n) => h("p", { class: "hint" }, n)),
      STORES.every((s) => !puts[s].length) && h("p", {}, "There is nothing new to import with these choices.")].filter(Boolean));
  };
  draw();
  sheet("Import a story", (close) => form("Import", async () => {
    if (STORES.some((s) => result.puts[s].length)) await commit(Object.fromEntries(STORES.filter((s) => result.puts[s].length).map((s) => [s, result.puts[s]])));
    close();
    location.hash = `#/title/${encodeURIComponent(result.title.id)}`;
    toast("Imported.");
  }, details));
}

export function settingsView() {
  let theme = "auto";
  try { theme = localStorage.getItem("theme") ?? "auto"; } catch { /* Keep the default. */ }
  const storage = h("p", { class: "hint" }, "Checking storage…");
  Promise.all([navigator.storage?.persisted?.(), navigator.storage?.estimate?.()]).then(([safe, size]) => {
    const used = size?.usage ? ` Using ${(size.usage / 1_000_000).toFixed(1)} MB.` : "";
    storage.textContent = `${safe ? "iOS has been asked not to clear this data, and agreed." : "iOS has not promised to keep this data if the phone runs out of space. Export now and then."}${used}`.replaceAll("iOS", apple() ? "iOS" : "The browser");
  }).catch(() => { storage.textContent = "This browser does not say how safely it keeps data. Export now and then."; });
  const version = h("p", { class: "hint" });
  globalThis.caches?.keys().then((all) => { const v = all.filter((k) => k.startsWith("codex-phone-")).at(-1); if (v) version.textContent = `Version ${v.slice(12)}`; }).catch(() => {});
  const days = unsavedDays(new Date());
  return { title: "Settings", back: "#/", content: [
    h("section", {}, h("h2", {}, "Appearance"), chips("Theme", { auto: "Automatic", light: "Light", dark: "Dark" }, theme, (t) => { try { localStorage.setItem("theme", t); } catch { toast("This browser does not remember settings."); } window.applyTheme(); })),
    h("section", {}, h("h2", {}, "Your data"), h("p", {}, "Everything you enter stays on this phone. There is no account and nothing is uploaded, so an exported file is your only copy elsewhere."),
      h("p", { class: "hint" }, days === null ? "Nothing has changed since your last export." : days < 1 ? "Changed since your last export." : `Not exported for ${days} ${days === 1 ? "day" : "days"}.`),
      h("div", { class: "pair" }, h("button", { class: "primary", onclick: exportData }, "Export"), h("button", { onclick: importFile }, "Import")),
      h("p", { class: "hint" }, "Import also reads a story exported from the desktop app."), storage),
    h("section", {}, h("h2", {}, "App"), h("p", {}, installed() ? "Installed. It works without a connection." : "Not installed. In Safari, tap Share, then Add to Home Screen."), version)] };
}
