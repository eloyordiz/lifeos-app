// Service worker: la app funciona sin conexión (sus archivos en caché). Nunca guarda llamadas a GitHub.
const VERSION = "lifeos-movil-1.1.0";
const ARCHIVOS = ["./", "index.html", "app.js", "cripto.js", "almacen.js", "vocabulario.js", "repaso_ui.js", "app.css", "repaso.css", "manifest.webmanifest", "icono.svg", "icono-192.png", "icono-512.png"];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(ARCHIVOS)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== VERSION).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});

self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== self.location.origin || url.pathname.includes("/repos/")) return;
  // Red primero (para recibir versiones nuevas) y caché si no hay conexión.
  // «no-cache»: revalidar siempre con el servidor, para no quedarse con un app.js viejo de la caché HTTP.
  const pedido = e.request.mode === "navigate" ? e.request : new Request(e.request, { cache: "no-cache" });
  e.respondWith(fetch(pedido).then((r) => {
    if (r.ok) { const copia = r.clone(); caches.open(VERSION).then((c) => c.put(e.request, copia)); }
    return r;
  }).catch(() => caches.match(e.request, { ignoreSearch: true }).then((r) => r || caches.match("index.html"))));
});
