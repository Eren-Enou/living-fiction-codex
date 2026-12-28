// Keeps the program on the phone so it opens without a connection. It never sees reading data.
// `python tools/stamp_phone.py` rewrites the next two lines whenever a file changes.
const VERSION = "abc4e11517b2";
const FILES = {"./": "sha256-2GaraspSloj6+BaejUiHebXEoI7Z0B1LhjPJATKV9gM=", "app.js": "sha256-PCSk7CXKxS6EmWEIPHU97btXPRxw7+/cGIz9pIm+Sw8=", "backup.js": "sha256-x6Ls0jNi4vRT1IFgsFuRiugBkBLuCNbqpi0vJwwmE4s=", "codex.js": "sha256-Kt4vfJs+hJMFO5rItdKuKgnW+EJN3Uga3QqhcecflUo=", "codexsheets.js": "sha256-el/O7ww/xHbXXhdQw/dS2gjX9l0uM9YC1RTgt4yjPtQ=", "codexviews.js": "sha256-1WVHzqXmt1aGom+ONjKFDnxxqSfjljOe1tgxlyIAcxM=", "db.js": "sha256-ws1HNjoodNPtUI/HvCmd7l1KjQ5y/2mGYMxgEOsYrdQ=", "extraction.js": "sha256-roOTkB8+bwPs+9ltjNSaE+KGnnz8wMSFDHtn10S+Fcw=", "icons/icon-180.png": "sha256-ZPhvQ3FiZxZxMJ2kQqulqKlrrfBWoSqu0ahsBZSLIWQ=", "icons/icon-192.png": "sha256-jXCkhKZYBFJVZ4512GiIOxqLa1hld7ZPxHCafXHH0cI=", "icons/icon-512.png": "sha256-AhRZZ0/iF59BbRuo8JJVgf5DtzY2FoSAEZoQqikytMA=", "icons/icon.svg": "sha256-33/eXNOvMK1XGMT8JpCrrGsuFaD0xYN5uqExFHgLklE=", "index.html": "sha256-2GaraspSloj6+BaejUiHebXEoI7Z0B1LhjPJATKV9gM=", "knowledge.js": "sha256-AT0fffItH0CF8JmQyJ0k9Y7Sa7/Nx29O3jss8UmvC/c=", "manifest.webmanifest": "sha256-CaFHMffc1uH8Zf0mO/tlRlbnRtrrVLBnirZG47uZ3cQ=", "model.js": "sha256-H36WabVvRXdXKT1sOXse5T40/0L0QQghM0H/n8TVixY=", "review.js": "sha256-0Gs2bWpQ9Yu9YCukk+TVz1i4xwepyfl8oWpm4pf4Ha0=", "settings.js": "sha256-D9EjyzxM3vqHZNaRcFCvX36W/2P1w9rRc1sklwx1ADM=", "sheets.js": "sha256-kmURTnc1bMJuCJVLiZnvB/m3eckAb5O8MOW09BxWDcw=", "store.js": "sha256-8aoFh4t1XYYrr679qrzKH9HPOfoijVElr62qQcGpKIk=", "style.css": "sha256-YG22rqFrDWVDtmWpDWWE/0Pl5AhELoaCcXLHGQ1+SjM=", "talk.js": "sha256-aVh/mOwdwc5Ncr0YcwJGWBgUDPyTroVDgnlKKZdn6bo=", "talksheets.js": "sha256-yHLYclLYmIQuHoGxxF9xbwCQPqhW1grFDCjtJjvXiUI=", "talkviews.js": "sha256-E6d9bZ6S58dct3VGzI3zgHmwmqtSt/VuAaNO2d7f9Ww=", "theme.js": "sha256-MkGgjOMSV8xJgFs5FzKJnRATYqABU1TiZ8jKR/ki0YE=", "transfer.js": "sha256-X0XpbVm6xXY1Swi43Pten+jNovJXZOPLl5lPXQyeu9k=", "ui.js": "sha256-9qJOneCM9zf4E9GQvN/kwEZUDgloLiyzLYaM86g2Mik=", "views.js": "sha256-DnLmo0IlvPMKFH5MHVkoCug0Veqbn9YDAkqFAyewj30=", "worldfile.js": "sha256-Fz2usFPcKSY7SiYGS/VPRJn1Jpw5guJjzR6mnykcwGk="};

const CACHE = `codex-phone-${VERSION}`;

self.addEventListener("install", (event) => event.waitUntil(
  // Past the browser's own cache, and only if every file is the one expected. A version is never a mix of old and new.
  caches.open(CACHE).then((cache) => cache.addAll(Object.entries(FILES).map(([f, integrity]) => new Request(f, { cache: "reload", integrity }))))));

self.addEventListener("activate", (event) => event.waitUntil(
  caches.keys().then((keys) => Promise.all(keys.filter((k) => k.startsWith("codex-phone-") && k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim())));

self.addEventListener("message", (event) => { if (event.data === "use-new-version") self.skipWaiting(); });

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET" || !request.url.startsWith(self.registration.scope)) return;
  event.respondWith(caches.open(CACHE).then((cache) => cache.match(request, { ignoreSearch: true })).then((hit) => hit ?? fetch(request)));
});
