// Listener de Web Push importado pelo Service Worker do VitePWA
self.addEventListener('push', (event) => {
  if (!event.data) return;
  let payload = { title: 'Meridian', body: 'Você tem um alerta agendado.', url: './' };
  try {
    const parsed = event.data.json();
    payload = {
      title: parsed.title || 'Meridian',
      body: parsed.body || 'Você tem um alerta agendado.',
      url: parsed.url || './',
    };
  } catch {
    payload.body = event.data.text() || payload.body;
  }

  event.waitUntil(
    self.registration.showNotification(payload.title, {
      body: payload.body,
      icon: './icon-192.png',
      badge: './icon-192.png',
      data: { url: payload.url },
    })
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const targetUrl = (event.notification.data && event.notification.data.url) || './';
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clients) => {
      for (const client of clients) {
        if ('focus' in client) {
          return client.focus();
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
      return undefined;
    })
  );
});
