'use strict';
// Keeps a copy of the app so it opens without a connection. Online, the newest version always wins.

const CACHE = 'fit-rater-app-test';
const FILES = ['./', 'storage.js', 'app.js', 'geist.woff2', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png'];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(FILES)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));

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
