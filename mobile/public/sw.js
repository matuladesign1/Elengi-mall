// Service de la version web d'Elengi Mall : rend l'application installable et garde ses fichiers pour
// une ouverture rapide. Les données (produits, messages, commandes) viennent toujours du serveur.
const CACHE = 'elengi-web-v1';
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  // Fichiers de l'application (noms uniques à chaque version) : depuis le cache, sinon le réseau
  if (url.pathname.startsWith('/_expo/') || url.pathname.startsWith('/assets/')) {
    e.respondWith(caches.open(CACHE).then(async (c) => (await c.match(req)) || fetch(req).then((r) => { if (r.ok) c.put(req, r.clone()); return r; })));
    return;
  }
  // Pages : toujours la dernière version, l'ancienne seulement hors connexion
  if (req.mode === 'navigate') {
    e.respondWith(fetch(req).then((r) => { caches.open(CACHE).then((c) => c.put('/', r.clone())); return r; }).catch(() => caches.match('/')));
  }
});
