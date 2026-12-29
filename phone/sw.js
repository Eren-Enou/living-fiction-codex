// Keeps the program on the phone so it opens without a connection. It never sees reading data.
// `python tools/stamp_phone.py` rewrites the next two lines whenever a file changes.
const VERSION = "ce77c0d893a7";
const FILES = {"./": "sha256-2GaraspSloj6+BaejUiHebXEoI7Z0B1LhjPJATKV9gM=", "about.js": "sha256-bpz8lxJGLNY2+3OONTYmpUZC/9Y5XzzGqKz9mgCFQXI=", "app.js": "sha256-XeOn4DZen4Vjock7TSYXWBvws1ySBxKNbuIFGt+rOf4=", "backup.js": "sha256-J9Ao978/kffgdBu5P8gUFG0sZamBZtly4mk4wEL0L1M=", "codex.js": "sha256-RJvG+ecStQA6v98saXTwLPC3s5XRFFws1gWaYiAtzqs=", "codexsheets.js": "sha256-LKLtQRr16qUHA+Vt/9B+h7k5ROBJZVbIfa0apR1xw1Y=", "codexviews.js": "sha256-BmlgnEP/qRAwKSdgRqelS7wupEy871i4FQZH1qm0V+w=", "db.js": "sha256-Tf/+ekbw7qo7I+SgpQjNs5VpAhXrEBoXyMrcNsR/Xtk=", "demo-story.js": "sha256-Nfd7ZEiYHZs1VXjY3+2oVyGJz9I9Xek56PZWINwFIZI=", "demo.js": "sha256-3uYnb6cbSI0ob9Tgn14zJBnpTXLVUcKjbquZ6S+gTZ4=", "discover.js": "sha256-EQEhHNtv51JDjiyqyppCwGFEtM3N7Q+mTedQ1l8tGq4=", "discoversheets.js": "sha256-z4xLZUxxHQQaWCI+8gnyhUN/GzxT24kNbKSBGCvWEHg=", "discoverviews.js": "sha256-gMqVzwK+mor2OQ7z94z/Xo+cKWU40boOxL9NdCJIlDs=", "extraction.js": "sha256-roOTkB8+bwPs+9ltjNSaE+KGnnz8wMSFDHtn10S+Fcw=", "guide.js": "sha256-n5VABV2ALvDzgBRztgcY2voO8uuHvCxOMjeymAtp7C8=", "icons/icon-180.png": "sha256-ZPhvQ3FiZxZxMJ2kQqulqKlrrfBWoSqu0ahsBZSLIWQ=", "icons/icon-192.png": "sha256-jXCkhKZYBFJVZ4512GiIOxqLa1hld7ZPxHCafXHH0cI=", "icons/icon-512.png": "sha256-AhRZZ0/iF59BbRuo8JJVgf5DtzY2FoSAEZoQqikytMA=", "icons/icon.svg": "sha256-33/eXNOvMK1XGMT8JpCrrGsuFaD0xYN5uqExFHgLklE=", "index.html": "sha256-2GaraspSloj6+BaejUiHebXEoI7Z0B1LhjPJATKV9gM=", "knowledge.js": "sha256-g48r+8Dauz6uuEZbWUtUdgaIPo6abO8jYdPstrJOUHw=", "manifest.webmanifest": "sha256-CaFHMffc1uH8Zf0mO/tlRlbnRtrrVLBnirZG47uZ3cQ=", "model.js": "sha256-gATqaQyF/EhpCpZnXdFuidQBRruul64bgOaX4duE0rU=", "recap.js": "sha256-6zYXfUVlTAWU9uAJabUDk9Lxazh93A0XE8CzcpSIcPg=", "review.js": "sha256-0Gs2bWpQ9Yu9YCukk+TVz1i4xwepyfl8oWpm4pf4Ha0=", "settings.js": "sha256-SY4SpsFK8i7OdgdvBJ7JL0ipFNQ5am60O7MwF+eZPnk=", "sheets.js": "sha256-HM/OtO1B4VEk4kXaVMJ3gqgigyUI5kRLQqhWJN13hMI=", "store.js": "sha256-gSOcVlDe4wKMGQeby2jgedV4bzBUi5KA5xpM1R2B1pU=", "style.css": "sha256-kjeHYRCrrve5T6RTNFFsVbKvWwEkywnik0ulC1sLkCQ=", "talk.js": "sha256-SYzYs554AwyqkwqinyiFoQ1FF0/nhfUYNW0sLDkPMEE=", "talksheets.js": "sha256-bZK4Yqm7gtgUc374xJe8Ei4cAEdsTfejk5x6l00vZOo=", "talkviews.js": "sha256-n9LyqYPtUCP8qKX57jDHRHXuup3mVt9IcY19VLaFqsM=", "taste.js": "sha256-8nw5f1IObS99Dp33qQ2+m23oxJ5affZZA5A/+FkmS9E=", "theme.js": "sha256-g93pqHxZ+cMzKC1cAc0NvaRvsK6i6ZTmrwJmm7GbA7w=", "transfer.js": "sha256-X0XpbVm6xXY1Swi43Pten+jNovJXZOPLl5lPXQyeu9k=", "ui.js": "sha256-02XXw17zSv1Mn5220awQh1Ys7WjR+lPV42t1xmT5z5Y=", "views.js": "sha256-FuSRmGCjFafEKWTbb/b5CW6wBbQvyJbZSmr01A53tIs=", "worldfile.js": "sha256-Fz2usFPcKSY7SiYGS/VPRJn1Jpw5guJjzR6mnykcwGk="};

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
