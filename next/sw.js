'use strict';
// Keeps a copy of the app so it opens without a connection. Online, the newest version always wins.

const CACHE = 'fit-rater-app-test';
const FILES = ['./', 'storage.js', 'app.js', 'geist.woff2', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png',
  'fonts/abril-fatface.woff2', 'fonts/anton.woff2', 'fonts/bebas-neue.woff2', 'fonts/caveat.woff2', 'fonts/cinzel.woff2', 'fonts/fredoka.woff2', 'fonts/monoton.woff2', 'fonts/pacifico.woff2', 'fonts/playfair-display.woff2', 'fonts/press-start-2p.woff2', 'fonts/righteous.woff2', 'fonts/space-grotesk.woff2', 'fonts/syne.woff2', 'fonts/unbounded.woff2', 'fonts/vt323.woff2'];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(FILES)).then(() => self.skipWaiting()));
});

// The list holds the copies of every page on solopass.github.io, so only this app's own old ones may go
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith(`${CACHE}-`)).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET' || !event.request.url.startsWith(self.registration.scope)) return;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    try {
      const response = await fetch(event.request, { cache: 'no-cache' });
      if (response.ok) await cache.put(event.request, response.clone());
      return response;
    } catch (err) {
      const saved = await cache.match(event.request, { ignoreSearch: true });
      if (saved) return saved;
      throw err;
    }
  })());
});
