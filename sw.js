const V = 'scaffale-v38';
const OFFLINE_PREFIX = 'scaffale-offline-';
const SHELL = [
  './', './index.html', './style.css', './ipod.css', './app.js', './ipod.js', './book-storage.js', './prepared-book.js', './book-navigation.js', './library/catalog.json', './manifest.webmanifest',
  './icon.svg', './icon-192.png', './icon-512.png', './apple-touch-icon.png', './icon-maskable.png',
  'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js',
  'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js'
];
self.addEventListener('install', e => {
  e.waitUntil(
    caches.open(V)
      .then(c => Promise.allSettled(SHELL.map(u => c.add(u.startsWith('./') ? new Request(u, { cache: 'reload' }) : u))))
      .then(() => self.skipWaiting())
  );
});
self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(k => Promise.all(k.filter(x => x.startsWith('scaffale-') && !x.startsWith(OFFLINE_PREFIX) && x !== V).map(x => caches.delete(x))))
      .then(() => self.clients.claim())
  );
});

async function serveRange(request, cached) {
  const header = request.headers.get('range') || '';
  const match = /bytes=(\d+)-(\d*)/i.exec(header);
  if (!match) return cached;
  const buf = await cached.arrayBuffer();
  const total = buf.byteLength;
  const start = Number(match[1]);
  const end = match[2] ? Math.min(Number(match[2]), total - 1) : total - 1;
  if (start >= total || start > end) {
    return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${total}` } });
  }
  const slice = buf.slice(start, end + 1);
  const headers = new Headers(cached.headers);
  headers.set('Content-Range', `bytes ${start}-${end}/${total}`);
  headers.set('Content-Length', String(slice.byteLength));
  headers.set('Accept-Ranges', 'bytes');
  return new Response(slice, { status: 206, statusText: 'Partial Content', headers });
}

self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  const url = new URL(e.request.url);
  if (e.request.headers.has('range')) {
    e.respondWith((async () => {
      const hit = await caches.match(e.request.url);
      if (hit) return serveRange(e.request, hit);
      return fetch(e.request);
    })());
    return;
  }
  // Keep non-offline large PDFs/prepared assets out of the app-shell cache.
  if (/\.(pdf|bin)$/i.test(url.pathname) || url.pathname.includes('/prepared/')) {
    e.respondWith(caches.match(e.request).then(hit => hit || fetch(e.request)));
    return;
  }
  e.respondWith(
    caches.match(e.request).then(hit => hit || fetch(e.request).then(res => {
      const copy = res.clone();
      caches.open(V).then(c => c.put(e.request, copy)).catch(() => { });
      return res;
    }).catch(() => e.request.mode === 'navigate' ? caches.match('./index.html') : Response.error()))
  );
});
