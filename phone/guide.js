// The short guide, and adding or removing the demo story.

import { DEMO, demoRecords } from "./demo.js";
import { commit, removeTitle, state } from "./store.js";
import { attempt, h, toast } from "./ui.js";

const PARTS = [
  ["Beside the place you read", "Keep reading where you do now. Codex remembers where you are in each story, what you thought, and who everyone is. It never opens or copies a chapter. Give a title its web address and one tap takes you back to it."],
  ["Already hundreds of chapters in?", "Add the title and type the last chapter you finished. That is enough: earlier chapters count as read before, not as today's reading. To fill the codex, open Discuss, then Find things to record, and write what you remember. You do not have to record anything to use the rest."],
  ["A codex without spoilers", "The codex holds people, places and mysteries, each with the chapter where you learned it. You see only what you know at your place. Look back to any earlier chapter to see the story as you knew it then."],
  ["Talking with an assistant", "Codex is not connected to any assistant. It writes a text with your question and what you know so far. You copy it into ChatGPT, Claude or another one, and paste the answer back. The text asks for no spoilers, but an assistant that knows the story can still slip."],
  ["What to read next", "Rate stories and give them a few tags. Codex then shows what the stories you enjoyed share, and compares your planned list with it, always with the reason. Finishing or dropping a story does not count as an opinion. Nothing is needed to add a title."],
  ["Save a copy now and then", "Everything is on this phone only. If it is lost, or the app is deleted from it, so is your library. Export makes one file with everything. Keep it in iCloud Drive or somewhere else. After reinstalling, choose Import a file."],
];

export const addDemo = () => attempt(async () => {
  const { default: story } = await import("./demo-story.js");
  if (!state.titles.has(DEMO)) await commit(demoRecords(story, new Date()));
  location.hash = `#/title/${DEMO}`;
});
export const removeDemo = () => attempt(async () => { const undo = await removeTitle(DEMO); location.hash = "#/"; toast("The demo is gone.", "Undo", undo); });
export const demoButton = (kind = "") => (state.titles.has(DEMO) ? h("button", { class: kind, onclick: removeDemo }, "Remove the demo story") : h("button", { class: kind, onclick: addDemo }, "Try a demo story"));

export const demoNotice = () => h("div", { class: "notice" }, h("p", {}, h("strong", {}, "A made-up story to try things on."), " Finish a chapter and see the codex grow. It is not in your history, journal or exported files."), h("button", { class: "wide", onclick: removeDemo }, "Remove the demo story"));

export const guideView = () => ({ title: "How it works", back: state.titles.size ? "#/settings" : "#/", content: [...PARTS.map(([name, words]) => h("section", {}, h("h2", {}, name), h("p", {}, words))), demoButton("wide")] });
