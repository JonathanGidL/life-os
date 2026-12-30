// Naikkan versi ini setiap kali kamu update aplikasi (v3, v4, dst)
const CACHE_NAME = 'orbit-cache-v5'; 

const ASSETS_TO_CACHE = [
  '/',
  '/manifest.webmanifest',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => {
      return cache.addAll(ASSETS_TO_CACHE);
    })
  );
  self.skipWaiting(); // Paksa SW baru langsung aktif
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((cacheNames) => {
      return Promise.all(
        cacheNames.map((cache) => {
          // Hapus SEMUA cache lama yang namanya bukan CACHE_NAME saat ini
          if (cache !== CACHE_NAME) {
            console.log('Menghapus cache lama:', cache);
            return caches.delete(cache);
          }
        })
      );
    })
  );
  self.clients.claim(); // Ambil kendali semua tab yang terbuka
});

self.addEventListener('push', (event) => {
  let data = {};
  try { data = event.data ? event.data.json() : {}; } catch {}
  const tag = `reminder-${data.itemId || 'x'}-${data.occurrence || ''}`;

  event.waitUntil(
    self.registration.showNotification(data.title || 'Reminder', {
      body: data.body || '',
      icon: '/icon-192.png',
      badge: '/badge.png',
      tag,
      renotify: true,
      requireInteraction: true,
      silent: false,
      vibrate: [200, 100, 200, 100, 200],
      actions: [
        { action: 'done', title: 'Selesai' },
        { action: 'snooze10', title: 'Tunda 10 mnt' },
        { action: 'open', title: 'Buka' },
      ],
      data: { url: data.url || '/calendar', itemId: data.itemId, tag },
    })
  );
});


self.addEventListener('fetch', (event) => {
  event.respondWith(
    fetch(event.request).catch(() => {
      return caches.match(event.request);
    })
  );
});

// ==========================================
// FITUR NOTIFIKASI (ANTI TENGGELAM)
// ==========================================

// Terima pesan dari aplikasi utama untuk menampilkan notifikasi
self.addEventListener('message', (event) => {
  if (event.data?.type === 'close-reminder' && event.data.tag) {
    self.registration.getNotifications({ tag: event.data.tag })
      .then((ns) => ns.forEach((n) => n.close()));
  }

  if (event.data?.type === 'SHOW_NOTIFICATION') {
    const p = event.data.payload || {};
    event.waitUntil(
      self.registration.showNotification(p.title || 'Reminder', {
        body: p.body || '',
        icon: '/icon-192.png',
        badge: '/badge.png',
        tag: p.tag,
        renotify: true,
        requireInteraction: true,
        silent: false,
        vibrate: [200, 100, 200],
        actions: [
          { action: 'done', title: 'Selesai' },
          { action: 'snooze10', title: 'Tunda 10 mnt' },
          { action: 'open', title: 'Buka' },
        ],
        data: p.data || {},
      })
    );
    return;
  }
});

// Saat notifikasi diklik
self.addEventListener('notificationclick', (event) => {
  const action = event.action;
  const d = event.notification.data || {};
  event.notification.close();

  if (action === 'done') {
    event.waitUntil(fetch('/api/reminders/ack', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ itemId: d.itemId }),
    }));
    return;
  }

  if (action === 'snooze10') {
    event.waitUntil(fetch('/api/reminders/snooze', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ itemId: d.itemId, minutes: 10 }),
    }));
    return;
  }

  event.waitUntil(
    clients.matchAll({ type: 'window', includeUncontrolled: true }).then((cs) => {
      for (const c of cs) {
        if ('focus' in c) { c.navigate(d.url || '/calendar'); return c.focus(); }
      }
      return clients.openWindow(d.url || '/calendar');
    })
  );
});