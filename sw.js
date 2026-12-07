/* Offline-First Service Worker — Emergency & Cyber Outage Prep Kit */
const CACHE_NAME = 'prep-kit-offline-v2026.12.7';
const PRECACHE_ASSETS = [
  './',
  './index.html',
  './styles.css',
  './data.js',
  './state-engine.js',
  './local-intel.js',
  './kit-extras.js',
  './shop-builder.js',
  './app.js',
  './manifest.webmanifest',
  './icons/icon.svg',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png',
  './icons/apple-touch-icon.png'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => Promise.all(PRECACHE_ASSETS.map((u) => cache.add(new Request(u, { cache: 'reload' })))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(
        keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))
      ))
      .then(() => self.clients.claim())
  );
});

function fetchWithTimeout(req, ms = 2500) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ms);
  return fetch(req, { signal: controller.signal }).finally(() => clearTimeout(timer));
}

/* Network-First (2.5s timeout -> instant offline cache fallback) for HTML, CSS, JS, and manifest
   so online visits and Add-to-Home-Screen always pick up fresh fixes, while Airplane Mode
   rejects fetch immediately (<5ms) and launches straight from cache.
   Icons remain Cache-First. Third-party API / retailer requests are never intercepted. */
self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  if (req.mode === 'navigate') {
    event.respondWith(
      fetchWithTimeout(new Request(req, { cache: 'no-cache' }), 2500)
        .then((res) => {
          if (res && res.ok && res.type === 'basic') {
            const clone = res.clone();
            caches.open(CACHE_NAME).then((c) => {
              c.put('./index.html', clone.clone());
              c.put('./', clone);
            });
          }
          return res;
        })
        .catch(() => caches.match('./index.html', { ignoreSearch: true }))
    );
    return;
  }

  const isCoreShell = /\/$|\.(?:html|css|js|webmanifest)$/i.test(url.pathname);
  if (isCoreShell) {
    event.respondWith(
      fetchWithTimeout(req, 2500)
        .then((res) => {
          if (res && res.ok && res.type === 'basic') {
            const clone = res.clone();
            caches.open(CACHE_NAME).then((c) => c.put(req, clone));
          }
          return res;
        })
        .catch(() => caches.match(req, { ignoreSearch: true }))
    );
    return;
  }

  event.respondWith(
    caches.match(req, { ignoreSearch: true }).then((cached) => {
      const networkFetch = fetch(req).then((res) => {
        if (res && res.ok && res.type === 'basic') {
          const clone = res.clone();
          caches.open(CACHE_NAME).then((c) => c.put(req, clone));
        }
        return res;
      }).catch(() => cached);
      return cached || networkFetch;
    })
  );
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'VERIFY_CACHE') {
    caches.open(CACHE_NAME).then(async (cache) => {
      const missing = [];
      const urls = [];
      for (const u of PRECACHE_ASSETS) {
        const match = await cache.match(u, { ignoreSearch: true });
        if (match) {
          urls.push(u);
        } else {
          missing.push(u);
        }
      }
      event.ports[0]?.postMessage({
        ok: missing.length === 0,
        cacheName: CACHE_NAME,
        count: urls.length,
        expected: PRECACHE_ASSETS.length,
        missing,
        urls
      });
    });
  }
});
