// Keeps the program on the phone so it opens without a connection. It never sees reading data.
// `python tools/stamp_phone.py` rewrites the next two lines whenever a file changes.
const VERSION = "e0e9d3ba8277";
const FILES = ["./", "app.js", "backup.js", "db.js", "icons/icon-180.png", "icons/icon-192.png", "icons/icon-512.png", "icons/icon.svg", "index.html", "manifest.webmanifest", "model.js", "settings.js", "sheets.js", "store.js", "style.css", "theme.js", "ui.js", "views.js"];

const CACHE = `codex-phone-${VERSION}`;

self.addEventListener("install", (event) => event.waitUntil(
  // Past the browser's own cache, so that a version is never a mix of old and new files.
  caches.open(CACHE).then((cache) => cache.addAll(FILES.map((f) => new Request(f, { cache: "reload" }))))));

self.addEventListener("activate", (event) => event.waitUntil(
  caches.keys().then((keys) => Promise.all(keys.filter((k) => k.startsWith("codex-phone-") && k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim())));

self.addEventListener("message", (event) => { if (event.data === "use-new-version") self.skipWaiting(); });

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET" || !request.url.startsWith(self.registration.scope)) return;
  event.respondWith(caches.open(CACHE).then((cache) => cache.match(request, { ignoreSearch: true })).then((hit) => hit ?? fetch(request)));
});
