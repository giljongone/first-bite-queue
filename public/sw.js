// Service worker: shows Web Push notifications (F-09) and opens the right screen when tapped.
self.addEventListener('push', (event) => {
  let data = { title: 'First Bite Queue', body: 'Something new happened.', url: '/' };
  try {
    data = { ...data, ...event.data.json() };
  } catch {}
  event.waitUntil(self.registration.showNotification(data.title, { body: data.body, icon: '/icon-192.png', data: { url: data.url } }));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = event.notification.data?.url || '/';
  event.waitUntil(clients.openWindow(url.startsWith('#') ? '/' + url : url));
});
