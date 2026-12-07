// ELZOGHBI MARKET — Lightweight PWA Service Worker (v1)
// Strategy:
//  - /assets/* and /images/* (immutable/hashed static assets): Cache-First
//  - /api/* or external Supabase/third-party endpoints: Network-Only (never cached here)
//  - Navigation HTML: Network-First with safe cached shell fallback

const STATIC_CACHE = 'elzoghbi-static-v1';
const SHELL_CACHE = 'elzoghbi-shell-v1';
const SHELL_URLS = ['/', '/manifest.json', '/favicon.svg', '/elzoghbi-emblem.webp'];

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
    ).then(() => self.clients.claim())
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

  // Immutable hashed Vite assets and static default images: Cache-First
  if (url.pathname.startsWith('/assets/') || url.pathname.startsWith('/images/')) {
    event.respondWith(
      caches.open(STATIC_CACHE).then(async (cache) => {
        const hit = await cache.match(req);
        if (hit) return hit;
        const res = await fetch(req);
        if (res && res.status === 200 && res.type === 'basic') {
          cache.put(req, res.clone()).catch(() => {});
        }
        return res;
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
