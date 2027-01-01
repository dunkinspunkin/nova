const CACHE = "nova-phone-shell-v7";
const SHELL = ["./", "./index.html", "./manifest.webmanifest", "./phone-bridge.js", "./phone.css", "./phone-keyboard.css", "./phone-keyboard.js", "./app.js", "./style.css", "./nova-192.png", "./nova-512.png"];
self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", (event) => {
  event.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.pathname.endsWith("/backend.json")) {
    event.respondWith(fetch(req).catch(() => caches.match(req)));
    return;
  }
  if (url.origin !== location.origin) return;
  event.respondWith(fetch(req).then((res) => {
    if (res.ok) {
      const copy = res.clone();
      caches.open(CACHE).then((c) => c.put(req, copy)).catch(() => {});
    }
    return res;
  }).catch(() => caches.match(req, { ignoreSearch: true }).then((hit) => hit || caches.match("./index.html"))));
});
