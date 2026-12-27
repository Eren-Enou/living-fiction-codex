// Keeps late answers off the screen.
//
// Every read of a world goes through a guard. When the reader moves to another fiction or chapter,
// what is on screen is cleared at once, and an answer is shown only if it is for the latest request
// and says it belongs to the fiction and chapter that were asked for.

const scope = ({ fiction, chapter }) => `${fiction ?? "library"}@${chapter ?? "latest"}`;

const belongs = (answer, { fiction, chapter }) =>
  (fiction ?? null) === null ||
  (answer.fiction_id === fiction && ((chapter ?? null) === null || answer.chapter === chapter));

// request: {fiction, chapter, ...}. A missing chapter means the reader's latest.
export function guarded({ load, show, clear, fail }) {
  let ticket = 0;
  let shown = null;
  return {
    async open(request) {
      const mine = ++ticket;
      if (scope(request) !== shown) { shown = null; clear(request); }
      try {
        const answer = await load(request);
        if (mine !== ticket) return;
        if (!belongs(answer, request)) throw new Error("The server answered for a different chapter. Reload the page.");
        shown = scope(request);
        show(answer, request);
      } catch (problem) {
        if (mine !== ticket) return;
        shown = null;
        clear(request);
        fail(problem, request);
      }
    },
    cancel(request = {}) { ticket++; shown = null; clear(request); },
  };
}
