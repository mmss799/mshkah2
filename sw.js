// ==========================================================================
// Mishkah service worker — offline-first caching.
// Strategy:
//   - App shell (HTML/CSS/JS) + bundled content JSON + icons: precached on
//     install (cache-first at runtime, so the app works with zero network
//     calls after first load, per Constraint 1).
//   - Anything not in the precache list (e.g. a future background content
//     update check) falls back to network, and network failure never
//     blocks the core reading/search/favorites/tasks flow because those
//     features never depend on a live fetch.
//
// Bump CACHE_VERSION whenever any precached file changes so clients pick
// up the new version instead of serving a stale cached copy forever.
// ==========================================================================

const CACHE_VERSION = 'mishkah-v4';
const PRECACHE_URLS = [
  './',
  './index.html',
  './manifest.json',
  './css/tokens.css',
  './css/base.css',
  './css/components.css',
  './css/home.css',
  './css/drawer.css',
  './css/books.css',
  './css/search.css',
  './css/reader.css',
  './css/favorites.css',
  './css/tasks.css',
  './js/main.js',
  './js/utils/icons.js',
  './js/state/context.js',
  './js/state/theme.js',
  './js/state/storage.js',
  './js/state/hijri.js',
  './js/data/content.js',
  './js/data/tasks.js',
  './js/data/refreshBanner.js',
  './js/components/AppHeader.js',
  './js/components/BottomNav.js',
  './js/components/Drawer.js',
  './js/components/ProgressRing.js',
  './js/screens/Home.js',
  './js/screens/StubScreen.js',
  './js/screens/Books.js',
  './js/screens/Search.js',
  './js/screens/Reader.js',
  './js/screens/Favorites.js',
  './js/screens/Tasks.js',
  './js/search/searchIndex.js',
  './js/reader/textRenderer.js',
  './js/reader/variantPopup.js',
  './js/reader/tasbih.js',
  './js/reader/textActions.js',
  './js/reader/readabilitySheet.js',
  './js/router.js',
  './data/entries.json',
  './data/categories.json',
  './data/books.json',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_VERSION).then((cache) => cache.addAll(PRECACHE_URLS)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_VERSION).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;

  event.respondWith(
    caches.match(event.request).then((cached) => {
      if (cached) return cached;
      return fetch(event.request)
        .then((networkResponse) => {
          // Opportunistically cache same-origin GETs we haven't seen yet
          // (defense in depth — the precache list above should already
          // cover everything the core app needs).
          const url = new URL(event.request.url);
          if (url.origin === self.location.origin && networkResponse.ok) {
            const clone = networkResponse.clone();
            caches.open(CACHE_VERSION).then((cache) => cache.put(event.request, clone));
          }
          return networkResponse;
        })
        .catch(() => {
          // Offline and not cached: for navigations, fall back to the
          // cached app shell so the app still opens instead of showing
          // the browser's default offline error page.
          if (event.request.mode === 'navigate') {
            return caches.match('./index.html');
          }
          return new Response('', { status: 504, statusText: 'Offline' });
        });
    })
  );
});
