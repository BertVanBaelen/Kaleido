/* global self */

// Minimal worker so the app stays installable; no caching or push yet.
self.addEventListener('install', () => {
  void self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});
