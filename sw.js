/**
 * Keeps the app on the phone so it works without reception.
 * Online: always fetch the newest files (and refresh the cache).
 * Offline: serve from the cache.
 *
 * Bump CACHE_VERSION after changing any file so phones pick up the update.
 * The cache name starts with "pratani-" so apps on the same GitHub Pages
 * domain (like OnIt) don't delete each other's caches.
 */
const CACHE_PREFIX = 'pratani-';
const CACHE_VERSION = 2;
const CACHE_NAME = `${CACHE_PREFIX}v${CACHE_VERSION}`;
const PAGE_TIMEOUT_MS = 3000;

const FILES = [
  './',
  'index.html',
  'manifest.webmanifest',
  'icon-180.png',
  'icon-192.png',
  'icon-512.png',
  'css/app.css',
  'js/main.js',
  'js/config.js',
  'js/store.js',
  'js/model.js',
  'js/filter.js',
  'js/recurrence.js',
  'js/schedule.js',
  'js/lessons.js',
  'js/todos.js',
  'js/reminders.js',
  'js/location.js',
  'js/sync.js',
  'js/backupFile.js',
  'js/data/holidays.js',
  'js/util/dom.js',
  'js/util/dates.js',
  'js/util/color.js',
  'js/ui/viewport.js',
  'js/ui/calendar.js',
  'js/ui/gestures.js',
  'js/ui/sheets.js',
  'js/ui/lessonEditor.js',
  'js/ui/teacherEditor.js',
  'js/ui/students.js',
  'js/ui/settings.js',
  'js/ui/todoList.js',
  'js/ui/todoSheet.js',
  'js/ui/dayInfo.js',
  'js/ui/banners.js',
  'js/ui/welcome.js',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(FILES))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  const isOldCache = (name) => name.startsWith(CACHE_PREFIX) && name !== CACHE_NAME;
  event.waitUntil(
    caches
      .keys()
      .then((names) => Promise.all(names.filter(isOldCache).map((name) => caches.delete(name))))
      .then(() => self.clients.claim()),
  );
});

const isPage = (request, url) =>
  request.mode === 'navigate' || url.pathname.endsWith('/') || url.pathname.endsWith('.html');

const timeout = (ms) => new Promise((_, reject) => setTimeout(reject, ms));

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'GET' || url.origin !== location.origin) return;

  event.respondWith(
    caches.open(CACHE_NAME).then(async (cache) => {
      const cached = await cache.match(event.request, { ignoreSearch: true });
      const fresh = fetch(event.request, { cache: 'no-cache' }).then((response) => {
        if (response.ok) cache.put(event.request, response.clone());
        return response;
      });
      // The page itself: network first (up to 3 seconds), then the cache.
      if (isPage(event.request, url)) {
        return Promise.race([fresh, timeout(PAGE_TIMEOUT_MS)]).catch(() => cached || fresh);
      }
      // Everything else: cache first, refreshed in the background.
      return cached || fresh.catch(() => cached);
    }),
  );
});
