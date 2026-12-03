// Deutsch Live service worker: keeps the app itself available offline (Anki export included).
// It never touches requests to other sites (speech engines, AI providers): live features always go to the network.
const CACHE = 'deutsch-live-' + (new URL(self.location.href).searchParams.get('v') || '1');
const SHELL = ['./', './index.html', './manifest.webmanifest', './icon-192.png', './icon-512.png'];

self.addEventListener('install', (e) => {
  self.skipWaiting();
  e.waitUntil(
    caches.open(CACHE).then(async (c) => {
      await c.addAll(SHELL).catch(() => undefined);
      // Every built file (listed at build time), so the app also works offline before each part was used once.
      try {
        const list = await (await fetch('./precache.json', { cache: 'no-store' })).json();
        await c.addAll(list.filter((f) => !f.endsWith('.html')).map((f) => './' + f));
      } catch {
        /* offline during install: files are cached when first used */
      }
    }),
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('deutsch-live-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (req.mode === 'navigate') {
    // Network first for the page itself, so updates arrive; the cached copy when offline. "no-cache" asks the
    // server every time (instead of the browser's 10-minute copy), so a new version shows up at once.
    e.respondWith(
      fetch(new Request(req, { cache: 'no-cache' }))
        .then((r) => {
          if (r.ok && r.type === 'basic') {
            const copy = r.clone();
            caches.open(CACHE).then((c) => c.put('./index.html', copy));
          }
          return r;
        })
        .catch(async () => (await caches.match('./index.html', { ignoreSearch: true })) || Response.error()),
    );
    return;
  }
  // Built files have content hashes in their names: cache first.
  e.respondWith(
    caches.match(req, { ignoreSearch: url.pathname.endsWith('.png') }).then(
      (hit) =>
        hit ||
        fetch(req).then((r) => {
          if (r.ok && r.type === 'basic') {
            const copy = r.clone();
            caches.open(CACHE).then((c) => c.put(req, copy));
          }
          return r;
        }),
    ),
  );
});
