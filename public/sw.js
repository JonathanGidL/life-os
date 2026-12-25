// Naikkan versi ini setiap kali kamu update aplikasi (v3, v4, dst)
const CACHE_NAME = 'orbit-cache-v4'; 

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
  if (event.data && event.data.type === 'SHOW_NOTIFICATION') {
    const { title, body, tag } = event.data.payload;
    
    self.registration.showNotification(title, {
      body: body,
      icon: '/icon-192x192.png',
      badge: '/icon-192x192.png',
      requireInteraction: true, // <--- KUNCI UTAMA: Notifikasi tidak akan hilang sampai diklik
      tag: tag, // Mencegah notifikasi dobel untuk event yang sama
      vibrate: [200, 100, 200], // Pola getar di HP
      data: event.data.payload.data
    });
  }
});

// Saat notifikasi diklik
self.addEventListener('notificationclick', (event) => {
  event.notification.close(); // Tutup notifikasi

  // Buka aplikasi saat notifikasi diklik
  event.waitUntil(
    clients.matchAll({ type: 'window' }).then((clientList) => {
      for (const client of clientList) {
        if (client.url === '/' && 'focus' in client) {
          return client.focus();
        }
      }
      if (clients.openWindow) {
        return clients.openWindow('/');
      }
    })
  );
});