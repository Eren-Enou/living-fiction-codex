// Keeps the program on the phone so it opens without a connection. It never sees reading data.
// `python tools/stamp_phone.py` rewrites the next two lines whenever a file changes.
const VERSION = "2af628bc0a49";
const FILES = {"./": "sha256-2GaraspSloj6+BaejUiHebXEoI7Z0B1LhjPJATKV9gM=", "app.js": "sha256-KVct/FVcLIMdrGFd9eUn381MwC28Vw4jSJf89tpd2MY=", "backup.js": "sha256-q6zofOzs+TXaytjUMkIm+z53vNo7yRwz8buaY+Z+FSM=", "codex.js": "sha256-2Y165LPK75ZIoNAYutU81+buAIYQMgeSIxkz2UU6N1g=", "codexsheets.js": "sha256-3rMPO/HwjIlDe9FPYTjZFiAEPCKTkHs46abp836Z1t0=", "codexviews.js": "sha256-TtXzdvpwFdFf0w/tnKCu5j965wcl8kLUH1EWJ6QFA24=", "db.js": "sha256-9mREzt+J4cDUY3PyTZLFYe4tYwZqq25gBCaZmL+y8no=", "icons/icon-180.png": "sha256-ZPhvQ3FiZxZxMJ2kQqulqKlrrfBWoSqu0ahsBZSLIWQ=", "icons/icon-192.png": "sha256-jXCkhKZYBFJVZ4512GiIOxqLa1hld7ZPxHCafXHH0cI=", "icons/icon-512.png": "sha256-AhRZZ0/iF59BbRuo8JJVgf5DtzY2FoSAEZoQqikytMA=", "icons/icon.svg": "sha256-33/eXNOvMK1XGMT8JpCrrGsuFaD0xYN5uqExFHgLklE=", "index.html": "sha256-2GaraspSloj6+BaejUiHebXEoI7Z0B1LhjPJATKV9gM=", "knowledge.js": "sha256-dQap4y5MUDIRjNWibGvV4efZnY6+56WEBol6c88DAno=", "manifest.webmanifest": "sha256-CaFHMffc1uH8Zf0mO/tlRlbnRtrrVLBnirZG47uZ3cQ=", "model.js": "sha256-H36WabVvRXdXKT1sOXse5T40/0L0QQghM0H/n8TVixY=", "settings.js": "sha256-fZn7qiLpyWcGsU3CuLRBnpx7ToTuBvdB/hhsOZzh45I=", "sheets.js": "sha256-kmURTnc1bMJuCJVLiZnvB/m3eckAb5O8MOW09BxWDcw=", "store.js": "sha256-YUafK72QdKkrEWAtjfOBvVdtRnsv9LpR9Z+iutL1aoA=", "style.css": "sha256-tPjb1twvAU8jHeWrDR8Al/wTiFI/23HBsWlsvVCVveI=", "theme.js": "sha256-MkGgjOMSV8xJgFs5FzKJnRATYqABU1TiZ8jKR/ki0YE=", "ui.js": "sha256-Kp92Y0x38tp39qrA8RX6rve4EPFkFmAHrxg9JofuUvA=", "views.js": "sha256-Nx16IYvpf8aPDIYECLcjX/U25T751ytgQbhtSlRiQCE=", "worldfile.js": "sha256-mQbPtJYDPMfvPCaL26RzPCBDjYTUonPRoiE5Ct4zU+0="};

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
