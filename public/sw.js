const CACHE_VERSION = 'kanji-app-v8';
const APP_SHELL = [
  '/',
  '/index.html',
  '/manifest.webmanifest',
  '/kanji-study-logo.png',
  '/icon-512.png',
  '/icon-maskable-512.png',
  '/apple-touch-icon.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_VERSION).then((cache) => cache.addAll(APP_SHELL)),
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then(async (names) => {
      const oldCaches = names.filter((name) => name !== CACHE_VERSION);
      await Promise.all(oldCaches.map((name) => caches.delete(name)));
      // Without an older cache this is a first visit, not an update.
      if (oldCaches.length === 0) return;
      const clients = await self.clients.matchAll();
      clients.forEach((client) => client.postMessage({ type: 'APP_UPDATE_AVAILABLE' }));
    }),
  );
  self.clients.claim();
});

// Files the page loaded before this worker took over
self.addEventListener('message', (event) => {
  if (event.data?.type !== 'CACHE_FILES') return;
  event.waitUntil(
    caches.open(CACHE_VERSION).then((cache) => Promise.allSettled(
      event.data.urls.map(async (url) => {
        if (!(await cache.match(url))) await cache.add(url);
      }),
    )),
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);

  if (url.pathname.startsWith('/api/')) return;
  if (request.method !== 'GET' || url.origin !== self.location.origin) return;

  if (request.mode === 'navigate' || url.pathname.endsWith('.html') || url.pathname === '/') {
    event.respondWith(
      fetch(request)
        .then((response) => {
          // Other pages, such as the data notices, must not replace the app
          if (response?.ok && (url.pathname === '/' || url.pathname === '/index.html')) {
            const clone = response.clone();
            caches.open(CACHE_VERSION).then((cache) => cache.put('/index.html', clone));
          }
          return response;
        })
        .catch(() => caches.match('/index.html')),
    );
    return;
  }

  event.respondWith(
    caches.match(request).then((cached) => {
      // The name of a built file changes with its content, so a cached one is never old
      if (cached && url.pathname.startsWith('/assets/')) return cached;
      const networkFetch = fetch(request)
        .then((response) => {
          if (response?.ok && response.type === 'basic') {
            const clone = response.clone();
            caches.open(CACHE_VERSION).then((cache) => cache.put(request, clone));
          }
          return response;
        })
        .catch(() => cached);

      return cached || networkFetch;
    }),
  );
});
