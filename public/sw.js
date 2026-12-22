// ELZOGHBI MARKET — Lightweight PWA Service Worker (v2)
// Strategy:
//  - /assets/* (immutable hashed Vite assets): Cache-First, size-capped
//  - /images/* (default images, same URL can change): Stale-While-Revalidate
//  - /api/* or external Supabase/third-party endpoints: Network-Only (never cached here)
//  - Navigation HTML: Network-First with safe cached shell fallback
// Bump CACHE_VERSION whenever this file's strategy changes; activate()
// deletes every cache that is not the current version.

const CACHE_VERSION = 'v13';
const STATIC_CACHE = `elzoghbi-static-${CACHE_VERSION}`;
const SHELL_CACHE = `elzoghbi-shell-${CACHE_VERSION}`;
const SHELL_URLS = ['/', '/manifest.json', '/favicon.svg', '/elzoghbi-emblem.webp'];
const STATIC_CACHE_MAX_ENTRIES = 120;

async function pruneCache(cacheName, maxEntries) {
  try {
    const cache = await caches.open(cacheName);
    const keys = await cache.keys();
    if (keys.length <= maxEntries) return;
    // Cache keys come back in insertion order: drop the oldest first so
    // hashed assets from previous deploys don't grow the cache forever.
    await Promise.all(keys.slice(0, keys.length - maxEntries).map((k) => cache.delete(k)));
  } catch (e) { /* pruning is best-effort */ }
}

self.addEventListener('install', (event) => {
  self.skipWaiting();
  event.waitUntil(
    caches.open(SHELL_CACHE).then((cache) => cache.addAll(SHELL_URLS).catch(() => {}))
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((k) => k !== STATIC_CACHE && k !== SHELL_CACHE)
          .map((k) => caches.delete(k))
      )
    ).then(() => pruneCache(STATIC_CACHE, STATIC_CACHE_MAX_ENTRIES))
     .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  // Never intercept cross-origin APIs (Supabase, Google Fonts, external product images)
  if (url.origin !== self.location.origin) return;
  // Never cache dynamic API endpoints
  if (url.pathname.startsWith('/api/')) return;

  // Immutable hashed Vite assets: Cache-First (URL changes when content does)
  if (url.pathname.startsWith('/assets/')) {
    event.respondWith(
      caches.open(STATIC_CACHE).then(async (cache) => {
        const hit = await cache.match(req);
        if (hit) return hit;
        const res = await fetch(req);
        if (res && res.status === 200 && res.type === 'basic') {
          cache.put(req, res.clone())
            .then(() => pruneCache(STATIC_CACHE, STATIC_CACHE_MAX_ENTRIES))
            .catch(() => {});
        }
        return res;
      })
    );
    return;
  }

  // Default images keep the same URL when replaced: serve cached instantly,
  // refresh in the background so a changed image reaches customers.
  if (url.pathname.startsWith('/images/')) {
    event.respondWith(
      caches.open(STATIC_CACHE).then(async (cache) => {
        const hit = await cache.match(req);
        const network = fetch(req)
          .then((res) => {
            if (res && res.status === 200 && res.type === 'basic') {
              cache.put(req, res.clone()).catch(() => {});
            }
            return res;
          })
          .catch(() => hit);
        return hit || network;
      })
    );
    return;
  }

  // HTML navigation requests: Network-First so updates land immediately
  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res && res.status === 200) {
            const copy = res.clone();
            caches.open(SHELL_CACHE).then((c) => c.put('/', copy)).catch(() => {});
          }
          return res;
        })
        .catch(() => caches.match('/'))
    );
  }
});

// Section 8.14: Web Push Notification listener (active once VAPID keys are configured)
self.addEventListener('push', (event) => {
  try {
    const data = event.data ? event.data.json() : {};
    const title = data.title || 'ELZOGHBI MARKET — الزغبي ماركت';
    const options = {
      body: data.body || 'تحديث جديد من الزغبي ماركت',
      icon: '/icons/icon-192.png',
      badge: '/icons/icon-192.png',
      data: { url: data.url || '/' }
    };
    event.waitUntil(self.registration.showNotification(title, options));
  } catch {}
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const targetUrl = (event.notification && event.notification.data && event.notification.data.url) || '/';
  event.waitUntil(self.clients.openWindow(targetUrl));
});
