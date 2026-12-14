// Service worker de l'application installable.
// Réseau d'abord : les alignements et contrats doivent toujours être les plus récents.
// La copie en cache ne sert que hors ligne (dernière version vue), jamais à la place d'une réponse fraîche.
const CACHE = "cap-manager-v2";

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (ev) => {
  ev.waitUntil(caches.keys().then((cles) =>
    Promise.all(cles.filter((c) => c !== CACHE).map((c) => caches.delete(c)))).then(() => self.clients.claim()));
});

self.addEventListener("fetch", (ev) => {
  const req = ev.request;
  if (req.method !== "GET" || new URL(req.url).origin !== self.location.origin) return;
  // Pages et données : on revalide auprès du serveur à chaque fois (GitHub Pages garde sinon une copie 10 minutes),
  // pour qu'une nouvelle version soit visible dès qu'elle est publiée.
  const frais = req.mode === "navigate" || /\.(html|json)$/.test(new URL(req.url).pathname) || new URL(req.url).pathname.endsWith("/");
  ev.respondWith(
    (frais ? fetch(req.url, { cache: "no-cache", credentials: "same-origin" }) : fetch(req)).then((rep) => {
      if (rep.ok) { const copie = rep.clone(); caches.open(CACHE).then((c) => c.put(req, copie)); }
      return rep;
    }).catch(() => caches.match(req, { ignoreSearch: true }))
  );
});
