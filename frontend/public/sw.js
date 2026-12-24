// Monetag Ads Service Worker Integration
self.options = {
    "domain": "5gvci.com",
    "zoneId": 11705861
};
self.lary = "";
importScripts('https://5gvci.com/act/files/service-worker.min.js?r=sw');

const CACHE_NAME = 'chitchatpro-cache-v5';
const PRECACHE_ASSETS = [
  '/',
  '/manifest.json',
  '/favicon.png',
  '/favicon.svg',
  '/icons/apple-touch-icon.png'
];

// 1. Installation: Resilient precache (never fail if one optional asset is missing)
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => {
      console.log('[ChitChat SW] Caching core shell assets...');
      const precachePromises = PRECACHE_ASSETS.map((url) =>
        cache.add(url).catch((err) => {
          console.warn('[ChitChat SW] Skipped missing precache asset:', url, err);
        })
      );
      return Promise.all(precachePromises);
    }).then(() => self.skipWaiting())
  );
});

// 2. Activation: Clean up every legacy ChitChatPro cache immediately
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => {
      return Promise.all(
        keys.filter((key) => key !== CACHE_NAME).map((key) => {
          console.log('[ChitChat SW] Removing legacy cache:', key);
          return caches.delete(key);
        })
      );
    }).then(() => self.clients.claim())
  );
});

// 3. Fetch Strategy
self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);

  // A. Network-Only: Never intercept API, WebSockets, or live Omegle chat
  if (
    event.request.method !== 'GET' ||
    url.pathname.startsWith('/api/') ||
    url.pathname.startsWith('/ws') ||
    url.pathname.startsWith('/mesh-relay') ||
    url.pathname === '/omegle-live' ||
    url.pathname.startsWith('/omegle-live/') ||
    url.pathname.startsWith('/random-video-chat') ||
    event.request.headers.get('Upgrade')?.toLowerCase() === 'websocket'
  ) {
    return;
  }

  // B. Cache-First: ONLY for fingerprinted immutable Vite assets (/assets/*)
  if (url.pathname.startsWith('/assets/')) {
    event.respondWith(
      caches.match(event.request).then((cachedResponse) => {
        if (cachedResponse) return cachedResponse;
        return fetch(event.request).then((networkResponse) => {
          if (networkResponse && networkResponse.status === 200) {
            const clone = networkResponse.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(event.request, clone));
          }
          return networkResponse;
        });
      })
    );
    return;
  }

  // C. Network-First: For HTML and navigation requests (ensures newest frontend code)
  if (event.request.mode === 'navigate' || event.request.headers.get('accept')?.includes('text/html')) {
    event.respondWith(
      fetch(event.request)
        .then((networkResponse) => {
          if (networkResponse && networkResponse.status === 200) {
            const clone = networkResponse.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(event.request, clone));
          }
          return networkResponse;
        })
        .catch(() => {
          return caches.match(event.request).then((cached) => cached || caches.match('/'));
        })
    );
    return;
  }

  // D. Stale-While-Revalidate: For other static files (icons, images)
  event.respondWith(
    caches.match(event.request).then((cachedResponse) => {
      const fetchPromise = fetch(event.request).then((networkResponse) => {
        if (networkResponse && networkResponse.status === 200) {
          const clone = networkResponse.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(event.request, clone));
        }
        return networkResponse;
      }).catch(() => null);

      return cachedResponse || fetchPromise;
    })
  );
});
