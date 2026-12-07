/* Offline-First Service Worker — Emergency & Cyber Outage Prep Kit */
const CACHE_NAME = 'prep-kit-offline-v2026.12.2';
const PRECACHE_ASSETS = [
  './',
  './index.html',
  './styles.css',
  './data.js',
  './state-engine.js',
  './local-intel.js',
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

/* Cache-First for same-origin app shell (instant 0ms Airplane Mode launch),
   with background refresh when online. Never intercept third-party API or retailer requests. */
self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  if (req.mode === 'navigate') {
    event.respondWith(
      caches.match('./index.html', { ignoreSearch: true })
        .then((cached) => cached || fetch(req))
        .catch(() => caches.match('./index.html'))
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
