// The smallest worker that keeps one file. When this is late too, the browser is late and not the app.
self.addEventListener("install", (event) => event.waitUntil(caches.open("control").then((cache) => cache.add("index.html"))));
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));
