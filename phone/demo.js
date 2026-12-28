// An optional made-up story that shows how things work. Not the reader's own: it is left out of history, totals, the
// journal, reminders and exported files, and can be removed at any time. Pure.

export const DEMO = "demo";

const place = (chapter) => ({ volume: null, chapter, page: null });

// Everything the demo consists of. `story` is the content of demo-story.js.
export function demoRecords(story, now) {
  const stamp = now.toISOString(), chapter = story.fiction.current_chapter, base = { titleId: DEMO, unit: "chapter", createdAt: stamp, updatedAt: stamp };
  const entry = (id, kind, at, body) => ({ id: `demo-${id}`, titleId: DEMO, kind, body, position: place(at), unit: "chapter", rating: null, outcome: kind === "theory" ? "open" : null, createdAt: stamp, updatedAt: stamp });
  const suggested = (key, kind, data) => ({ key, kind, data: { ...data, known_from: chapter }, state: "pending", made: null, also: [] });
  return {
    titles: [{ id: DEMO, title: story.fiction.title, author: story.fiction.author, format: "serial", status: "reading", ongoing: true, unit: "chapter", length: story.tables.chapters.length, position: place(chapter), link: "", cover: "",
      createdAt: stamp, startedAt: null, finishedAt: null, updatedAt: stamp }],
    worlds: [{ id: `${DEMO}-world`, titleId: DEMO, source: DEMO, document: story, updatedAt: stamp }],
    journal: [entry("1", "moment", 4, "The Heron bowed to an empty chair, and Corin was nowhere in the crowd."),
      entry("2", "theory", 5, "Blue fire took the ledger. Wren's lantern burns blue too. She is afraid it was her.")],
    discussions: [{ ...base, id: "demo-talk", at: 5, kind: "exchange", topic: "mysteries", question: "What do we actually know about who burned the ledger?", entry_id: 11, parent: null,
      body: "Two things are established: the ledger was destroyed, and the fire was blue.\n\nThe rest is testimony. Ilse blames the Heron, but she was already hunting them. Wren noticed that the flame matched her own lantern, which she has reason to worry about.\n\nSo far nothing says who was there." }],
    batches: [{ ...base, id: "demo-suggestions", at: chapter, material: "Wren swore the Company's oath in the rain. She promised Ilse never to lie to her. Corin Vail got uneasy again when the Company came up.", fingerprint: "", handles: { entries: [], records: [] }, items: [
      suggested("promise", "fact", { subject: { id: 1 }, predicate: "promise", value: "Never to lie to Ilse Marrow", basis: "narrative", quote: "She promised Ilse never to lie to her", links: [] }),
      suggested("corin", "entity", { kind: "character", name: "Corin Vail", description: "Uneasy when the Company comes up", quote: "Corin Vail got uneasy again", existing: null })] }],
  };
}
