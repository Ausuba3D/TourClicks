const CACHE_NAME = 'tourclicks-pwa-v2.1.0';
const OCR_CACHE = 'tourclicks-ocr-runtime-v1';

const APP_SHELL = [
  './',
  './index.html',
  './manifest.webmanifest',
  './css/theme.css',
  './js/core.js',
  './js/ps1260-streams.js',
  './js/pdf.js',
  './js/ocr.js',
  './js/app.js',
  './assets/ps3971-template.webp',
  './assets/tourclicks-logo.png',
  './icons/favicon-32.png',
  './icons/apple-touch-icon.png',
  './icons/tourclicks-icon.png',
  './icons/tourclicks-icon-512.png'
];

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then(cache => cache.addAll(APP_SHELL))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(
        keys
          .filter(key => key !== CACHE_NAME && key !== OCR_CACHE)
          .map(key => caches.delete(key))
      ))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);

  // Cache Tesseract WASM / worker / traineddata so OCR stays fast & offline after first load
  if (
    url.hostname.includes('jsdelivr.net') ||
    url.hostname.includes('unpkg.com') ||
    url.pathname.endsWith('.traineddata.gz') ||
    url.pathname.endsWith('.wasm')
  ) {
    event.respondWith(
      caches.open(OCR_CACHE).then(async cache => {
        const cached = await cache.match(event.request);
        if (cached) return cached;
        const response = await fetch(event.request);
        if (response.ok) cache.put(event.request, response.clone());
        return response;
      })
    );
    return;
  }

  if (url.origin !== self.location.origin) return;

  if (event.request.mode === 'navigate') {
    event.respondWith(
      fetch(event.request)
        .then(response => {
          if (response.ok) {
            caches.open(CACHE_NAME).then(cache => cache.put('./index.html', response.clone()));
          }
          return response;
        })
        .catch(() => caches.match('./index.html'))
    );
    return;
  }

  // Network-first with offline cache fallback for all same-origin app shell assets
  event.respondWith(
    fetch(event.request)
      .then(response => {
        if (response.ok) {
          const copy = response.clone();
          caches.open(CACHE_NAME).then(cache => cache.put(event.request, copy));
        }
        return response;
      })
      .catch(() => caches.match(event.request))
  );
});
