self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(dropSavedCopy());
});

self.addEventListener('fetch', (event) => {
  event.respondWith(fetch(event.request));
});

async function dropSavedCopy() {
  const keys = await caches.keys();
  await Promise.all(keys.map((key) => caches.delete(key)));
  const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
  await self.registration.unregister();
  await Promise.all(windows.map((client) => client.navigate(client.url)));
}
