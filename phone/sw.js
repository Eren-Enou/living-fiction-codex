// Keeps the program on the phone so it opens without a connection. It never sees reading data.
// `python tools/stamp_phone.py` rewrites the next two lines whenever a file changes.
const VERSION = "fd878b674906";
const FILES = {"./": "sha256-2GaraspSloj6+BaejUiHebXEoI7Z0B1LhjPJATKV9gM=", "about.js": "sha256-nH4nh7WKyZbz/3MBZbiaWLsjnj+lQ0qHRWg9fo/9m8U=", "app.js": "sha256-6El2PDaZkL6/zFdGxnC/cQZMSv0Yp9dCEt3R1D6WVK4=", "backup.js": "sha256-DkRR1xjEwOYW+zYIJXNPbRLWkhYhN7mioM8SmPlut7g=", "codex.js": "sha256-RJvG+ecStQA6v98saXTwLPC3s5XRFFws1gWaYiAtzqs=", "codexsheets.js": "sha256-LKLtQRr16qUHA+Vt/9B+h7k5ROBJZVbIfa0apR1xw1Y=", "codexviews.js": "sha256-BmlgnEP/qRAwKSdgRqelS7wupEy871i4FQZH1qm0V+w=", "db.js": "sha256-0T2xXe82SWxIcRIqHQWo6zSIuKCH1GFP5hbFcdM5bAI=", "demo-story.js": "sha256-Nfd7ZEiYHZs1VXjY3+2oVyGJz9I9Xek56PZWINwFIZI=", "demo.js": "sha256-3uYnb6cbSI0ob9Tgn14zJBnpTXLVUcKjbquZ6S+gTZ4=", "extraction.js": "sha256-roOTkB8+bwPs+9ltjNSaE+KGnnz8wMSFDHtn10S+Fcw=", "guide.js": "sha256-fv6LC1vSdsZYGH9+CKbqqDgohK7tfwwu5oqaHQ3wVcg=", "icons/icon-180.png": "sha256-ZPhvQ3FiZxZxMJ2kQqulqKlrrfBWoSqu0ahsBZSLIWQ=", "icons/icon-192.png": "sha256-jXCkhKZYBFJVZ4512GiIOxqLa1hld7ZPxHCafXHH0cI=", "icons/icon-512.png": "sha256-AhRZZ0/iF59BbRuo8JJVgf5DtzY2FoSAEZoQqikytMA=", "icons/icon.svg": "sha256-33/eXNOvMK1XGMT8JpCrrGsuFaD0xYN5uqExFHgLklE=", "index.html": "sha256-2GaraspSloj6+BaejUiHebXEoI7Z0B1LhjPJATKV9gM=", "knowledge.js": "sha256-AT0fffItH0CF8JmQyJ0k9Y7Sa7/Nx29O3jss8UmvC/c=", "manifest.webmanifest": "sha256-CaFHMffc1uH8Zf0mO/tlRlbnRtrrVLBnirZG47uZ3cQ=", "model.js": "sha256-oyoKgjK1XSQL59dXf1XlbotV+K7z3L5KIBzXc+U2/kY=", "recap.js": "sha256-6zYXfUVlTAWU9uAJabUDk9Lxazh93A0XE8CzcpSIcPg=", "review.js": "sha256-0Gs2bWpQ9Yu9YCukk+TVz1i4xwepyfl8oWpm4pf4Ha0=", "settings.js": "sha256-Hw7hQS4fIGlK0pm1tEaX3y/mP/hQKc71wdbB4eAmfoA=", "sheets.js": "sha256-WQwt1m1BHgu8DFOjAMBvNU94Wek9XJeeXtxHICWcWNo=", "store.js": "sha256-rW65xfq6P+eHCG0rinWIKO272U0w/fBReNBRisstZZs=", "style.css": "sha256-pKoOgtHmCvO/WkYodgDCHXPdjYkGUQs8ldvj/wNv9Ys=", "talk.js": "sha256-SYzYs554AwyqkwqinyiFoQ1FF0/nhfUYNW0sLDkPMEE=", "talksheets.js": "sha256-8/7r/jP0JzFrOLnFwJBe4GKh0RIPZlKP2qmymNSuJ5s=", "talkviews.js": "sha256-n9LyqYPtUCP8qKX57jDHRHXuup3mVt9IcY19VLaFqsM=", "theme.js": "sha256-g93pqHxZ+cMzKC1cAc0NvaRvsK6i6ZTmrwJmm7GbA7w=", "transfer.js": "sha256-X0XpbVm6xXY1Swi43Pten+jNovJXZOPLl5lPXQyeu9k=", "ui.js": "sha256-9qJOneCM9zf4E9GQvN/kwEZUDgloLiyzLYaM86g2Mik=", "views.js": "sha256-kNfD8frCpcC0aHE/l0vJ8iuo7woXffBwP60NdFJozNs=", "worldfile.js": "sha256-Fz2usFPcKSY7SiYGS/VPRJn1Jpw5guJjzR6mnykcwGk="};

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
