// Service worker : permet l'utilisation hors ligne (réseau d'abord, cache en secours)
const CACHE = 'workout-timer-v234';
const ASSETS = ['./', './index.html', './style.css', './i18n.js', './app.js', './manifest.json', './favicon.svg', './icon.svg', './icon-512.png'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(ASSETS)));
  self.skipWaiting();
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))));
  self.clients.claim();
});

// Réseau d'abord, mais sans attendre un réseau lent (salle de sport en sous-sol…) :
// si la réponse tarde plus de 1,5 s, on sert la copie locale ; le réseau termine en arrière-plan
// et met la copie à jour pour la prochaine ouverture.
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  const net = fetch(e.request, { cache: 'no-cache' }).then((res) => {
    if (res.ok) {
      const copy = res.clone();
      caches.open(CACHE).then((c) => c.put(e.request, copy));
    }
    return res;
  });
  e.waitUntil(net.catch(() => {}));
  e.respondWith((async () => {
    const cached = await caches.match(e.request, { ignoreSearch: true });
    if (!cached) return net;
    const slow = new Promise((resolve) => setTimeout(() => resolve(cached), 1500));
    return Promise.race([net.catch(() => cached), slow]);
  })());
});
