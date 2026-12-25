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

  // Ambil item yang punya reminder
  const items = await db.items.filter((i) => !i.deleted_at && !!i.metadata?.reminder).toArray();
  const now = Date.now();

  for (const item of items) {
    const reminderTime = new Date(item.metadata.reminder).getTime();
    const diffMinutes = (reminderTime - now) / (1000 * 60);

    // Fire kalau: reminder time sudah dekat (≤ 5 menit) dan belum pernah di-notif
    const alreadyShown = sessionStorage.getItem(`notified-${item.id}`);
    if (diffMinutes <= 5 && diffMinutes >= -60 && !alreadyShown) {
      sessionStorage.setItem(`notified-${item.id}`, '1');

      if ('serviceWorker' in navigator && navigator.serviceWorker.controller) {
        navigator.serviceWorker.controller.postMessage({
          type: 'SHOW_NOTIFICATION',
          payload: {
            title: `⏰ ${item.title}`,
            body: `Reminder: ${new Date(item.metadata.reminder).toLocaleString('id-ID')}`,
            tag: `reminder-${item.id}`,
            data: { url: item.type === 'note' ? '/notes' : '/' },
          },
        });
      }
    }
  }
}