const CACHE_NAME = 'minesweeper-pwa-v1';
const APP_SHELL = [
  './',
  './index.html',
  './manifest.webmanifest',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/apple-touch-icon.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then(async (cache) => {
        const shellUrls = APP_SHELL.map((path) => new URL(path, self.registration.scope));
        await cache.addAll(shellUrls);

        const indexUrl = new URL('./index.html', self.registration.scope);
        const indexResponse = await fetch(indexUrl);
        const indexHtml = await indexResponse.clone().text();
        await cache.put(indexUrl, indexResponse);

        const assetUrls = [...indexHtml.matchAll(/(?:src|href)="([^"]+)"/g)]
          .map((match) => new URL(match[1], indexUrl))
          .filter((url) => url.origin === self.location.origin);

        await cache.addAll(assetUrls);
      })
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((cacheNames) =>
        Promise.all(cacheNames.filter((name) => name !== CACHE_NAME).map((name) => caches.delete(name))),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;

  event.respondWith(
    caches.match(event.request).then((cachedResponse) => {
      if (cachedResponse) return cachedResponse;

      return fetch(event.request)
        .then((networkResponse) => {
          const shouldCache =
            networkResponse.ok &&
            new URL(event.request.url).origin === self.location.origin &&
            ['document', 'script', 'style', 'image', 'manifest'].includes(event.request.destination);

          if (shouldCache) {
            const responseCopy = networkResponse.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(event.request, responseCopy));
          }

          return networkResponse;
        })
        .catch(() => caches.match(new URL('./index.html', self.registration.scope)));
    }),
  );
});
