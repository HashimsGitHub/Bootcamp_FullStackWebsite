// Service worker: makes the site installable and keeps public pages readable offline.
// Bump CACHE_VERSION whenever the files in APP_SHELL change in a way old caches must not keep.

const CACHE_VERSION = 'v1';
const SHELL_CACHE = `shell-${CACHE_VERSION}`;
const DATA_CACHE = `data-${CACHE_VERSION}`;
const IMAGE_CACHE = `images-${CACHE_VERSION}`;
const IMAGE_CACHE_LIMIT = 60;

const APP_SHELL = [
  '/',
  '/index.html',
  '/styles.css',
  '/app.js',
  '/shared.js',
  '/content.js',
  '/admin.js',
  '/match-widgets.js',
  '/manifest.webmanifest',
  '/icons/icon.svg',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
  '/images/sports/generic/hero.jpg'
];

// Public, read-only data that is safe to keep for offline reading. Nothing
// about the signed-in user or team rosters is ever stored here.
const PUBLIC_DATA = /^\/api\/(?:site|news|fixtures)$/;
const PUBLIC_IMAGES = /^\/(?:api\/images\/[^/]+|images\/sports\/.+|icons\/.+)$/;

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(SHELL_CACHE);
    await Promise.all(APP_SHELL.map((url) => cache.add(url).catch(() => {})));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keep = new Set([SHELL_CACHE, DATA_CACHE, IMAGE_CACHE]);
    const names = await caches.keys();
    await Promise.all(names.filter((name) => !keep.has(name)).map((name) => caches.delete(name)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (request.mode === 'navigate') {
    event.respondWith(networkFirst(request, SHELL_CACHE, () => caches.match('/index.html')));
    return;
  }

  if (url.pathname === '/api/auth/me') {
    // Offline, behave as a signed-out visitor so cached public pages still render.
    event.respondWith(fetch(request).catch(() => jsonResponse({ user: null })));
    return;
  }

  if (PUBLIC_DATA.test(url.pathname)) {
    event.respondWith(networkFirst(request, DATA_CACHE));
    return;
  }

  if (url.pathname.startsWith('/api/')) return;

  if (PUBLIC_IMAGES.test(url.pathname)) {
    event.respondWith(cacheFirst(request, IMAGE_CACHE, IMAGE_CACHE_LIMIT));
    return;
  }

  event.respondWith(staleWhileRevalidate(request, SHELL_CACHE));
});

async function networkFirst(request, cacheName, fallback) {
  const cache = await caches.open(cacheName);
  try {
    const response = await fetch(request);
    if (response.ok) cache.put(request, response.clone());
    return response;
  } catch {
    const cached = await cache.match(request);
    if (cached) return cached;
    if (fallback) {
      const fallbackResponse = await fallback();
      if (fallbackResponse) return fallbackResponse;
    }
    return offlineResponse(request);
  }
}

async function cacheFirst(request, cacheName, limit) {
  const cache = await caches.open(cacheName);
  const cached = await cache.match(request);
  if (cached) return cached;
  try {
    const response = await fetch(request);
    if (response.ok) {
      await cache.put(request, response.clone());
      trimCache(cache, limit);
    }
    return response;
  } catch {
    return offlineResponse(request);
  }
}

async function staleWhileRevalidate(request, cacheName) {
  const cache = await caches.open(cacheName);
  const cached = await cache.match(request);
  const network = fetch(request).then((response) => {
    if (response.ok) cache.put(request, response.clone());
    return response;
  }).catch(() => null);
  return cached || (await network) || offlineResponse(request);
}

async function trimCache(cache, limit) {
  const keys = await cache.keys();
  for (const key of keys.slice(0, Math.max(0, keys.length - limit))) {
    await cache.delete(key);
  }
}

function jsonResponse(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' }
  });
}

function offlineResponse(request) {
  if (request.headers.get('Accept')?.includes('application/json')) {
    return jsonResponse({ error: 'You are offline. Connect to the internet and try again.' }, 503);
  }
  return new Response('You are offline.', { status: 503, headers: { 'Content-Type': 'text/plain' } });
}
