const BUILD_ID = '__BUILD_ID__';
const V = `gandhilibrary-app-${BUILD_ID}`;
const OFFLINE_PREFIX = 'scaffale-offline-';
const SHELL = [
  './', './index.html', './style.css', './app.js', './book-storage.js', './prepared-book.js', './book-navigation.js', './library/catalog.json', './manifest.webmanifest',
  './icon.svg', './icon-192.png', './icon-512.png', './apple-touch-icon.png', './icon-maskable.png',
  'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js',
  'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js'
];
self.addEventListener('install', e => {
  e.waitUntil((async () => {
    const cache = await caches.open(V);
    const localFiles = SHELL.filter(url => url.startsWith('./')).map(url =>
      new Request(new URL(url, self.registration.scope), { cache: 'reload' }));
    const externalFiles = SHELL.filter(url => !url.startsWith('./'));
    try {
      await cache.addAll(localFiles);
      await Promise.allSettled(externalFiles.map(url => cache.add(url)));
    } catch (error) {
      await caches.delete(V);
      throw error;
    }
  })());
});

self.addEventListener('message', e => {
  if (e.data?.type === 'SKIP_WAITING') self.skipWaiting();
});

self.addEventListener('activate', e => {
  e.waitUntil((async () => {
    const keys = await caches.keys();
    const oldCaches = keys.filter(name =>
      ( /^scaffale-v\d+$/.test(name) || name.startsWith('gandhilibrary-app-') ) &&
      !name.startsWith(OFFLINE_PREFIX) &&
      name !== V);
    await Promise.all(oldCaches.map(name => caches.delete(name)));
    await self.clients.claim();
  })());
});

const rangeBufferCache = new Map();

async function getRangeBuffer(url, cached) {
  let promise = rangeBufferCache.get(url);
  if (promise) {
    rangeBufferCache.delete(url);
    rangeBufferCache.set(url, promise);
    return promise;
  }
  promise = cached.arrayBuffer().catch(err => {
    if (rangeBufferCache.get(url) === promise) rangeBufferCache.delete(url);
    throw err;
  });
  rangeBufferCache.set(url, promise);
  if (rangeBufferCache.size > 6) {
    const oldest = rangeBufferCache.keys().next().value;
    rangeBufferCache.delete(oldest);
  }
  return promise;
}

async function serveRange(request, cached) {
  const header = request.headers.get('range') || '';
  const match = /bytes=(\d+)-(\d*)/i.exec(header);
  if (!match) return cached;
  const buf = await getRangeBuffer(request.url, cached);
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
  // Keep non-offline large PDFs/prepared assets out of the app-shell cache, while caching small book covers.
  if (/\.(pdf|bin)$/i.test(url.pathname) || (url.pathname.includes('/prepared/') && !/\/cover\.jpg$/i.test(url.pathname))) {
    e.respondWith(caches.match(e.request).then(hit => hit || fetch(e.request)));
    return;
  }
  e.respondWith((async () => {
    const cache = await caches.open(V);
    const hit = await cache.match(e.request);
    if (hit) return hit;
    try {
      const response = await fetch(e.request);
      if (response.ok) await cache.put(e.request, response.clone());
      return response;
    } catch (error) {
      if (e.request.mode === 'navigate') {
        const fallback = await cache.match(new URL('./index.html', self.registration.scope));
        if (fallback) return fallback;
      }
      throw error;
    }
  })());
});
