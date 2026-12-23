/* global self, caches, clients, files, version */

// `vite build` defines `files` and `version` above this code; see vite.config.js.
const shell = `kaleido-${version}`;

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const updating = (await caches.keys()).some((name) => name.startsWith('kaleido-'));
      const cache = await caches.open(shell);
      await cache.addAll(files.map((file) => new Request(file, { cache: 'reload' })));
      // An update waits until the page asks for it: a reload would lose what is being typed.
      if (!updating) await self.skipWaiting();
    })(),
  );
});

self.addEventListener('message', (event) => {
  event.waitUntil(
    (async () => {
      const sourceId = event.source?.id;
      if (!sourceId) return;

      const client = await clients.get(sourceId);
      if (!client) return;

      if (new URL(client.url).origin !== self.location.origin) return;
      if (event.data === 'apply-update') await self.skipWaiting();
    })(),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const old = (await caches.keys()).filter((name) => name !== shell);
      await Promise.all(old.map((name) => caches.delete(name)));
      await clients.claim();
    })(),
  );
});

// The app comes from the cache, every page address being the same shell. The API never does.
self.addEventListener('fetch', (event) => {
  const { request } = event;
  const { origin, pathname } = new URL(request.url);
  if (request.method !== 'GET' || origin !== self.location.origin) return;
  if (/^\/(api|health)(\/|$)/.test(pathname)) return;
  event.respondWith(
    (async () => {
      const cache = await caches.open(shell);
      const cached = await cache.match(request.mode === 'navigate' ? '/' : request);
      return cached ?? fetch(request);
    })(),
  );
});

self.addEventListener('push', (event) => {
  const { title, body, url, tag } = event.data.json();
  event.waitUntil(
    (async () => {
      // The server sends again when it is not sure that a reminder arrived; that one makes no sound.
      const shown = await self.registration.getNotifications({ tag });
      await self.registration.showNotification(title, {
        body,
        tag,
        renotify: !shown.some(({ data }) => data?.url === url),
        icon: '/icon-192.png',
        data: { url },
      });
    })(),
  );
});

// An open app decides itself how to get to the page, because it may hold unsaved input.
self.addEventListener('notificationclick', (event) => {
  const { url } = event.notification.data;
  event.notification.close();
  event.waitUntil(
    (async () => {
      const [client] = await clients.matchAll({ type: 'window', includeUncontrolled: true });
      if (!client) {
        await clients.openWindow(url);
        return;
      }
      client.postMessage({ open: url });
      await client.focus();
    })(),
  );
});
