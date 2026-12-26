'use strict';

// Cache Storage is shared by all projects on the same GitHub Pages origin.
const scope = self.registration.scope;
const cacheName = 'one-more-bounce:' + scope;
const files = ['index.html', 'site.webmanifest', 'apple-touch-icon.png',
  'favicon-16.png', 'favicon-32.png', 'icon-192.png', 'icon-512.png'];
const urls = files.map(file => new URL(file, scope).href);
const home = urls[0];
let pending = Promise.resolve();

async function refresh() {
  const cache = await caches.open(cacheName);
  const previous = await cache.match(home);
  // addAll is atomic. A failed download leaves the complete previous set intact.
  await cache.addAll(urls.map(url => new Request(url, {
    cache: 'no-cache', redirect: 'error', mode: 'same-origin'
  })));
  if (!previous) return;
  const current = await cache.match(home);
  if (await previous.text() === await current.text()) return;
  const windows = await self.clients.matchAll({type: 'window'});
  for (const client of windows) client.postMessage('game-updated');
}

function syncFiles() {
  // A reconnect may arrive while a previous offline request is still failing.
  pending = pending.then(refresh, refresh);
  return pending;
}

self.addEventListener('install', event => {
  event.waitUntil(syncFiles().then(() => self.skipWaiting()));
});

self.addEventListener('activate', event => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener('message', event => {
  if (event.data !== 'refresh-game') return;
  event.waitUntil(syncFiles().then(
    () => event.source?.postMessage('offline-ready'),
    async () => {
      const cache = await caches.open(cacheName);
      if (await cache.match(home)) event.source?.postMessage('offline-ready');
    }
  ));
});

self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  url.search = '';
  const key = url.href === scope ? home : url.href;
  if (!urls.includes(key)) return;
  event.respondWith(caches.open(cacheName)
    .then(cache => cache.match(key))
    .catch(() => null)
    .then(response => response || fetch(request)));
});
