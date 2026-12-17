/* global self */

self.addEventListener('push', (event) => {
  if (event.data?.text() === 'device-test') {
    event.waitUntil(
      self.registration.showNotification('Kaleido device test', {
        body: 'Tap to open the device test.',
        icon: '/icon-192.png',
      }),
    );
  }
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil(openDeviceTest());
});

async function openDeviceTest() {
  const target = '/device-test?notification=1';
  const [client] = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
  if (client) {
    // The installed window can close between matching it and focusing it.
    const focused = await client
      .navigate(target)
      .then((page) => page?.focus())
      .catch(() => undefined);
    if (focused) {
      return;
    }
  }
  await self.clients.openWindow(target);
}
