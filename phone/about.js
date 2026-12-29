// What this version is. CHANGELOG.md says more.

export const VERSION = "1.1.0-preview";
export const CHANGES = ["What to read next: your planned and paused stories, with what speaks for and against each.",
  "Your taste, drawn from your ratings and tags. You can correct every conclusion.",
  "Tags, reasons, filters, and a text that asks an assistant for ideas.",
  "The Reading screen shows what waits for you, your last note, a link to the story and a recap.",
  "Pasting an assistant's answer takes one tap. A follow-up in the same chat copies only the question. Questions can be kept and used again.",
  "Deleted things stay deleted when you import an older copy, and an import can be undone.",
  "A short guide, and a made-up story to try things on.",
  "Text follows the size you chose in iOS."];

// A newer version that is downloaded and waits. Set by app.js, shown in Settings.
export const update = { start: null };

// Offers a downloaded version, once. Browsers may finish the download before this listens and then say nothing more, so it
// looks at what is there as well as waiting for word, and looks again a little later.
export function watchFor(registration, controlled, offer) {
  let offered = null;
  const check = () => {
    const ready = registration.waiting ?? (registration.installing?.state === "installed" ? registration.installing : null);
    if (ready && ready !== offered && controlled()) { offered = ready; offer(ready); }
  };
  const follow = () => { registration.installing?.addEventListener("statechange", check); check(); };
  registration.addEventListener("updatefound", follow);
  follow();
  for (const wait of [1000, 3000, 10000]) setTimeout(check, wait);
  return check;
}
