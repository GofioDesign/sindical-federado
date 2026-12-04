const PREFIX = `sindical-writer-${encodeURIComponent(new URL('./', self.location).pathname)}-`;
const CACHE = `${PREFIX}WRITER_CACHE_VERSION`;
const PATHS = ['./', './index.html', './manifest.webmanifest', './icon.svg', '../assets/style.css', '../assets/publisher.css', '../assets/publisher.js', '../assets/editorial-model.js', '../assets/editorial-render.js', '../assets/editorial-storage.js', '../assets/article-package.js', '../assets/feed-import.js'];
const URLS = PATHS.map(path => new URL(path, self.location).href);
self.addEventListener('install', event => { event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(URLS)).then(() => self.skipWaiting())); });
self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(key => key.startsWith(PREFIX) && key !== CACHE).map(key => caches.delete(key)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', event => {
  // Never cache drafts, API responses, accounts, remote images or other site pages.
  if (event.request.method !== 'GET' || !URLS.includes(event.request.url)) return;
  event.respondWith(caches.open(CACHE).then(async cache => {
    const saved = await cache.match(event.request);
    if (saved) return saved;
    return fetch(event.request);
  }));
});
