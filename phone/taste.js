// What a story is like, and what that says about the reader. Pure functions: no storage, no screen.
//
// Only two things count as knowing what the reader enjoys: what they said, and how they rated stories. Finishing or
// dropping something is a hint at most, shown as one and never used. How much or how often somebody reads depends on
// release schedules and free time, and what a review says cannot be read reliably, so neither is used at all.

import { DEMO } from "./demo.js";
import { fold } from "./model.js";

export const TAGS = { genre: "Genre", subgenre: "Subgenre", theme: "Theme", trope: "Trope", mood: "Mood", style: "Narration", own: "Personal" };
export const PLURAL = { genre: "Genres", subgenre: "Subgenres", theme: "Themes", trope: "Tropes", mood: "Moods", style: "Narration", own: "Personal tags" };
// A few to start with. What the reader has used before is offered first.
export const STARTERS = {
  genre: ["Fantasy", "Science fiction", "Mystery", "Romance", "Horror", "Historical", "Thriller", "Adventure", "Comedy", "Drama"],
  subgenre: ["Progression fantasy", "LitRPG", "Cultivation", "Isekai", "Urban fantasy", "Epic fantasy", "Space opera", "Slice of life", "Superhero", "Post-apocalyptic"],
  theme: ["Found family", "Identity", "Revenge", "Survival", "War", "Politics", "Grief", "Power and its cost", "Redemption"],
  trope: ["Slow burn", "Time loop", "Magic academy", "Underdog", "Reincarnation", "Dungeon", "Rivals", "Mentor", "Crafting", "Kingdom building"],
  mood: ["Light", "Cosy", "Dark", "Tense", "Funny", "Hopeful", "Melancholic"],
  style: ["First person", "Several viewpoints", "Slow pace", "Fast pace", "Character driven", "Plot driven", "Unreliable narrator", "Detailed magic system"],
  own: [],
};
export const LONGEST = 60, MOST_TAGS = 60;

export const tagName = (text) => String(text ?? "").replace(/\s+/g, " ").trim();
// The same word is the same tag, whatever its spelling or kind.
export const tagKey = (name) => fold(tagName(name));
export function addTag(tags, kind, text) {
  const name = tagName(text);
  if (!tagKey(name)) throw new Error("Write a tag first.");
  if (name.length > LONGEST) throw new Error(`A tag can be up to ${LONGEST} characters long.`);
  if (tags.some((t) => tagKey(t.name) === tagKey(name))) return tags;
  if (tags.length >= MOST_TAGS) throw new Error(`A story can have up to ${MOST_TAGS} tags.`);
  return [...tags, { kind, name }];
}

const mine = (titles) => titles.filter((t) => t.id !== DEMO);

// Every tag in the library: { key, name, kind, count }, most used first. Spelling and kind follow the first use.
export function vocabulary(titles) {
  const found = new Map();
  for (const t of [...mine(titles)].sort((a, b) => a.createdAt.localeCompare(b.createdAt))) for (const { kind, name } of t.tags ?? []) {
    const key = tagKey(name), known = found.get(key);
    if (known) {
      known.count++;
      // Two imported libraries can disagree about a tag. Keep the more private classification.
      if (kind === "own") known.kind = kind;
    } else found.set(key, { key, name, kind, count: 1 });
  }
  return [...found.values()].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
}

// The spelling and kind already in use, so that one tag does not become two.
export const known = (titles, name) => vocabulary(titles).find((t) => t.key === tagKey(name)) ?? null;

// What to offer while a tag is typed: tags in use before starters, and the reader's own spelling.
export function suggest(titles, kind, typed, tags) {
  const has = new Set(tags.map((t) => tagKey(t.name))), used = vocabulary(titles), known = new Set(used.map((t) => t.key)), word = tagKey(typed);
  const fits = (key) => !has.has(key) && key.includes(word);
  return [...used.filter((t) => t.kind === kind || (word && t.kind !== kind)).sort((a, b) => (b.kind === kind) - (a.kind === kind)), ...STARTERS[kind].map((name) => ({ key: tagKey(name), name, kind })).filter((t) => !known.has(t.key))]
    .filter((t) => fits(t.key)).slice(0, 14);
}

// Why

// [words, whether it says something about the story]. Lack of time says nothing about it.
export const EVENTS = { start: "Why you started", paused: "Why you paused", completed: "Why you finished", dropped: "Why you dropped it" };
export const WHY = {
  start: { premise: ["The premise", true], author: ["Liked the author", true], similar: ["Like something I enjoyed", true], friend: ["Recommended by someone", false], assistant: ["Suggested by an assistant", false], popular: ["Everyone talks about it", false], easy: ["Wanted something light", false] },
  paused: { time: ["No time", false], waiting: ["Waiting for more chapters", false], other: ["Reading something else", false], mood: ["Not in the mood", false], interest: ["Losing interest", true], confusing: ["Hard to follow", true] },
  completed: { loved: ["Enjoyed it to the end", true], curious: ["Wanted to know how it ends", true], characters: ["Stayed for the characters", true], duty: ["Finished it out of habit", true] },
  dropped: { interest: ["Lost interest", true], pace: ["The pace", true], characters: ["The characters", true], writing: ["The writing", true], direction: ["Where the story went", true], content: ["Content I do not want to read", true], stopped: ["It stopped being released", false], time: ["No time", false], access: ["Could not read it any more", false] },
};
export const wordsFor = (r) => r.picks.map((p) => WHY[r.event][p][0]);
export const about = (r) => r.picks.some((p) => WHY[r.event][p][1]);
export const reason = (title, event) => (title.reasons ?? []).find((r) => r.event === event && !r.past) ?? null;

// Empty ones are left out, so that a title without them is stored as it was before they existed.
export function withDetails(title, { tags = title.tags ?? [], reasons = title.reasons ?? [] }) {
  const { tags: _, reasons: __, ...rest } = title;
  return { ...rest, ...(tags.length && { tags }), ...(reasons.length && { reasons }) };
}
export function withReason(title, event, picks, note, now) {
  const others = (title.reasons ?? []).filter((r) => r.event !== event || r.past), old = reason(title, event);
  const next = picks.length || note.trim() ? [{ event, picks, note: note.trim(), at: old?.at ?? now.toISOString() }] : [];
  return withDetails(title, { reasons: [...others, ...next] });
}

// Taste

// The latest rated review of each story. `journal` holds only entries the reader has reached.
export function ratings(titles, journal) {
  const ids = new Set(mine(titles).map((t) => t.id)), found = new Map();
  // The title screen and rating editor take the first review in journal order.
  for (const e of journal) if (e.kind === "review" && e.rating && ids.has(e.titleId) && e.createdAt > (found.get(e.titleId)?.createdAt ?? "")) found.set(e.titleId, e);
  return new Map([...found].map(([id, e]) => [id, e.rating]));
}
export const LIKED = 4, DISLIKED = 2, ENOUGH = 2;

export const STANCES = { like: "I like this", avoid: "I would rather not", ignore: "Draw no conclusion" };
export const tasteId = (name) => tagKey(name);

// What is known about each tag, and where it comes from:
//   said      the reader decided: { stance }
//   ratings   at least two rated stories have it and clearly agree: { stance }
//   mixed     rated stories disagree
//   little    fewer than two rated stories
// Each keeps its stories, so that the reader can judge the reason and not only the result. Personal tags are left out:
// they are for keeping order, and say nothing about the story.
export function profile(titles, journal, tastes) {
  const rated = ratings(titles, journal), own = mine(titles), tags = new Map();
  const entry = (name, kind) => { const key = tagKey(name); if (!tags.has(key)) tags.set(key, { key, name, kind, liked: [], disliked: [], between: [], finished: [], left: [], unrated: 0, stories: 0 }); return tags.get(key); };
  const spelled = new Map(vocabulary(titles).map((t) => [t.key, t]));
  for (const t of [...own].sort((a, b) => a.title.localeCompare(b.title, undefined, { numeric: true }))) for (const tag of t.tags ?? []) {
    if (tag.kind === "own") continue;
    const first = spelled.get(tagKey(tag.name));
    if (first.kind === "own") continue;
    const e = entry(first.name, first.kind), r = rated.get(t.id), known = { id: t.id, title: t.title, rating: r ?? null };
    e.stories++;
    if (r >= LIKED) e.liked.push(known); else if (r <= DISLIKED) e.disliked.push(known); else if (r) e.between.push(known);
    else { e.unrated++; const left = reason(t, "dropped"); if (t.status === "completed") e.finished.push(known); else if (t.status === "dropped" && left && about(left)) e.left.push(known); }
  }
  const preferences = tastes.filter((t) => t.kind !== "own" && spelled.get(t.id)?.kind !== "own");
  for (const t of preferences) entry(t.name, t.kind);
  const said = new Map(preferences.map((t) => [t.id, t.stance])), everyone = [...rated.values()], likes = (list) => list.filter((r) => r >= LIKED).length;
  for (const e of tags.values()) {
    const good = e.liked.length, bad = e.disliked.length, n = good + bad + e.between.length;
    e.rated = n;
    e.shows = n < ENOUGH ? "little" : good >= ENOUGH && good >= 3 * bad && good > e.between.length ? "like" : bad >= ENOUGH && bad >= 3 * good && bad > e.between.length ? "avoid" : "mixed";
    e.source = said.has(e.key) ? "said" : e.shows === "little" ? "little" : e.shows === "mixed" ? "mixed" : "ratings";
    e.stance = e.source === "said" ? said.get(e.key) : e.source === "ratings" ? e.shows : null;
    // Somebody who likes nearly everything they rate does not like this in particular.
    const others = everyone.length - n;
    e.common = e.shows === "like" && (!others || (likes(everyone) - good) / others >= good / n);
    e.differs = e.source === "said" && ["like", "avoid"].includes(e.stance) && ["like", "avoid"].includes(e.shows) && e.stance !== e.shows;
  }
  const all = [...tags.values()].sort((a, b) => b.rated - a.rated || b.stories - a.stories || a.name.localeCompare(b.name));
  const tagged = own.filter((t) => (t.tags ?? []).some((x) => spelled.get(tagKey(x.name)).kind !== "own"));
  return { tags: new Map(all.map((e) => [e.key, e])), all, rated, titles: own.length, tagged: tagged.length,
    both: tagged.filter((t) => rated.has(t.id)).length };
}

// Tags that at least two enjoyed stories share, with those stories.
export const shared = (known) => known.all.filter((e) => e.liked.length >= ENOUGH).sort((a, b) => b.liked.length - a.liked.length || a.disliked.length - b.disliked.length);

export const list = (names) => (names.length < 3 ? names.join(" and ") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`);
const some = (stories, most = 3) => (stories.length > most ? `${stories.slice(0, most).map((s) => s.title).join(", ")} and ${stories.length - most} more` : list(stories.map((s) => s.title)));
export const COMMON = "You like most of what you rate, so your ratings tell stories apart only a little.";
// The reason in words. Counts of stories, never a probability.
export function because(e) {
  const parts = [e.liked.length && `You rated ${some(e.liked)} 4 or 5.`, e.disliked.length && `You rated ${some(e.disliked)} 1 or 2.`, e.between.length && `You rated ${some(e.between)} 3.`].filter(Boolean);
  return parts.join(" ") || "No story with this tag is rated yet.";
}
export function hints(e) {
  return [e.finished.length && `You finished ${some(e.finished)}, but did not rate ${e.finished.length === 1 ? "it" : "them"}.`, e.left.length && `You dropped ${some(e.left)} for a reason to do with the story.`].filter(Boolean).join(" ");
}
