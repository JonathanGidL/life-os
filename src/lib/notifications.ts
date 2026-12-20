import { db } from './db';
import { expandAllRecurrences } from './recurrence';

export async function requestNotificationPermission() {
  if (!('Notification' in window)) {
    console.log('Browser ini tidak mendukung notifikasi.');
    return false;
  }
  const permission = await Notification.requestPermission();
  return permission === 'granted';
}

export async function checkAndShowNotifications() {
  if (Notification.permission !== 'granted') return;

  // 1. Ambil semua event hari ini
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const tomorrow = new Date(today);
  tomorrow.setDate(tomorrow.getDate() + 1);

  const rawItems = await db.items.filter((i) => !i.deleted_at).toArray();
  const events = expandAllRecurrences(rawItems, today, tomorrow).filter((item) => {
    if (!item.start_time) return false;
    const d = new Date(item.start_time);
    return d >= today && d < tomorrow;
  });

  const now = new Date().getTime();

  // 2. Cek setiap event
  events.forEach(event => {
    if (!event.start_time) return;
    
    const eventTime = new Date(event.start_time).getTime();
    const diffMinutes = (eventTime - now) / (1000 * 60);

    // 3. Jika event akan mulai dalam 15 menit (dan belum lewat)
    if (diffMinutes > 0 && diffMinutes <= 15) {
      // Kirim pesan ke Service Worker untuk menampilkan notifikasi
      if ('serviceWorker' in navigator && navigator.serviceWorker.controller) {
        navigator.serviceWorker.controller.postMessage({
          type: 'SHOW_NOTIFICATION',
          payload: {
            title: `⏰ Segera Mulai: ${event.title}`,
            body: `Jadwal ini akan dimulai dalam ${Math.round(diffMinutes)} menit lagi (${new Date(event.start_time).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' })}).`,
            tag: `event-${event.id}`, // Tag unik agar tidak dobel
            data: { url: '/calendar' }
          }
        });
      }
    }
  });
}