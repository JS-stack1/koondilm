// Hoiab lehe failid seadmes, et rakendus avaneks ka ilma internetita. Ilmaandmeid siin ei hoita.
const V = "koondilm-38", F = ["./", "index.html", "stiil.css", "jaamad.js", "aemet.js", "arvutus.js", "leht.js", "aike.js", "vihm.js", "kaart.js", "hoiatused.js", "synk.js", "tegelik.js", "zonad.json", "manifest.webmanifest", "ikoon-180.png", "ikoon-192.png", "ikoon-512.png"];
self.addEventListener("install", e => e.waitUntil(caches.open(V).then(c => c.addAll(F.map(f => new Request(f, { cache: "reload" })))).then(() => self.skipWaiting())));
self.addEventListener("activate", e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x.startsWith("koondilm-") && x !== V).map(x => caches.delete(x)))).then(() => self.clients.claim())));
self.addEventListener("fetch", e => {
  if (e.request.method !== "GET" || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(fetch(e.request.url, { cache: "no-cache" }).then(r => { if (r.ok) { const k = r.clone(); e.waitUntil(caches.open(V).then(c => c.put(e.request, k))); } return r; }).catch(() => caches.match(e.request, { ignoreSearch: true })));
});
