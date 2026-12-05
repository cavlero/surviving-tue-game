/* Offline support: cache the app shell on first load, serve cache-first afterwards. */
const CACHE = 'survive-tue-v2-9';
const FILES = ['./', 'index.html', 'styles.css', 'engine.js', 'app.js', 'data.json', 'manifest.webmanifest', 'icon.svg',
  'fonts/Lato-Regular.woff2', 'fonts/Lato-Bold.woff2', 'fonts/Lato-Black.woff2'];
self.addEventListener('install', (e) => { e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  // Never cache the classroom session (live API, event streams) or the projector page.
  if (e.request.method !== 'GET' || u.origin !== location.origin || u.pathname.includes('/api/') || /\/host(\.|\/|$)/.test(u.pathname)) return;
  e.respondWith(caches.match(e.request, { ignoreSearch: true }).then((hit) => hit || fetch(e.request).then((res) => {
    const copy = res.clone(); caches.open(CACHE).then((c) => c.put(e.request, copy)); return res;
  })));
});
