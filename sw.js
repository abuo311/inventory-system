/* Service worker: makes the app shell available offline.
 * Data is NOT cached here; it lives in IndexedDB (see assets/js/db.js).
 * Bump VERSION after changing files so devices fetch the new app shell. */
const VERSION = 'v5';
const CACHE = 'inventory-shell-' + VERSION;
const SHELL = [
  './',
  'index.php',
  'assets/brand/bentech-mark.png',
  'assets/brand/bentech-logo.png',
  'assets/presets.json',
  'assets/css/app.css',
  'assets/js/db.js',
  'assets/js/core.js',
  'assets/js/ui.js',
  'assets/js/data.js',
  'assets/js/sync.js',
  'assets/js/page-dashboard.js',
  'assets/js/page-pos.js',
  'assets/js/page-sales.js',
  'assets/js/page-products.js',
  'assets/js/page-import.js',
  'assets/js/page-stock.js',
  'assets/js/page-people.js',
  'assets/js/page-expenses.js',
  'assets/js/page-reports.js',
  'assets/js/page-settings.js',
  'assets/js/page-website.js',
  'assets/js/app.js'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE)
      .then((cache) => Promise.all(SHELL.map((url) =>
        cache.add(new Request(url, { cache: 'reload' })).catch(() => null))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('inventory-shell-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return;
  // Never cache API traffic: the app handles "offline" itself.
  if (url.pathname.includes('/api/')) return;
  // Only the app itself is handled here. The showcase website and the installer are left to the network.
  const ROOT = new URL('./', self.location.href).pathname;
  if (url.pathname.startsWith(ROOT + 'website/') || url.pathname.endsWith('install.php')) return;

  // Page loads: network first (so updates arrive), cached shell when offline.
  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res.ok && (url.pathname === ROOT || url.pathname === ROOT + 'index.php')) {
            const copy = res.clone();
            caches.open(CACHE).then((c) => c.put('index.php', copy));
          }
          return res;
        })
        .catch(() => caches.match('index.php', { ignoreSearch: true }).then((r) => r || caches.match('./')))
    );
    return;
  }

  // Static files: serve from cache immediately, refresh in the background.
  event.respondWith(
    caches.match(req).then((exact) => exact || caches.match(req, { ignoreSearch: true })).then((cached) => {
      const refresh = fetch(req)
        .then((res) => {
          if (res.ok) {
            const copy = res.clone();
            caches.open(CACHE).then((c) => c.put(req, copy));
          }
          return res;
        })
        .catch(() => cached);
      return cached || refresh;
    })
  );
});
