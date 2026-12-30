import { db } from './db';

export function urlBase64ToUint8Array(base64String: string) {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const raw = atob(base64);
  const out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

export async function requestNotificationPermission(): Promise<NotificationPermission> {
  if (typeof Notification === 'undefined') return 'denied';
  if (Notification.permission === 'granted') return 'granted';
  return await Notification.requestPermission();
}

let inFlightSubscribe: Promise<PushSubscription | null> | null = null;

export async function ensurePushSubscription() {
  if (inFlightSubscribe) return inFlightSubscribe;

  inFlightSubscribe = (async () => {
    if (!('serviceWorker' in navigator) || !('PushManager' in window)) return null;

    const perm = await requestNotificationPermission();
    if (perm !== 'granted') return null;

    const reg = await navigator.serviceWorker.ready;
    let sub = await reg.pushManager.getSubscription();

    if (!sub) {
      sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(
          process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY!
        ),
      });
    }

    const json = sub.toJSON();
    const deviceId = localStorage.getItem('orbit-device-id') || crypto.randomUUID();
    localStorage.setItem('orbit-device-id', deviceId);

    await fetch('/api/reminders/subscribe', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        device_id: deviceId,
        endpoint: json.endpoint,
        keys: json.keys,
        platform: navigator.platform,
        user_agent: navigator.userAgent,
      }),
    });

    return sub;
  })();

  try {
    return await inFlightSubscribe;
  } finally {
    inFlightSubscribe = null;
  }
}

export async function checkAndShowNotifications() {
  if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return;

  const items = await db.items.filter((i) =>
    !i.deleted_at &&
    !!i.reminder_at &&
    !i.reminder_ack_at &&
    !i.reminder_sent_at
  ).toArray();

  const now = Date.now();
  const reg = await navigator.serviceWorker.ready;
  const controller = reg.active;

  for (const item of items) {
    const reminderTime = new Date(item.reminder_at!).getTime();
    const diffMinutes = (reminderTime - now) / (1000 * 60);

    // Window: reminder barusan lewat (0..-5 menit), atau mau jatuh tempo (0..1 menit ke depan)
    const inWindow = (diffMinutes <= 1 && diffMinutes >= -5);
    const alreadyShown = sessionStorage.getItem(`notified-${item.id}-${item.reminder_at}`);
    if (!inWindow || alreadyShown) continue;

    sessionStorage.setItem(`notified-${item.id}-${item.reminder_at}`, '1');

    const payload = {
      title: `⏰ ${item.title}`,
      body: `Reminder: ${new Date(item.reminder_at!).toLocaleString('id-ID')}`,
      tag: `reminder-${item.id}-${item.reminder_at}`, // samakan dengan push tag
      data: {
        url: item.type === 'note' ? '/notes' : item.type === 'task' ? '/tasks' : '/calendar',
        itemId: item.id,
        tag: `reminder-${item.id}-${item.reminder_at}`,
      },
    };

    if (controller) {
      controller.postMessage({ type: 'SHOW_NOTIFICATION', payload });
    } else {
      // fallback kalau SW belum aktif
      new Notification(payload.title, {
        body: payload.body,
        tag: payload.tag,
        requireInteraction: true,
        icon: '/icon-192.png',
      });
    }
  }
}