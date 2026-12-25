'use client';

import { useEffect } from 'react';
import { requestNotificationPermission, checkAndShowNotifications } from '@/lib/notifications';

export default function NotificationManager() {
  useEffect(() => {
    requestNotificationPermission().then((granted) => {
      if (granted) {
        checkAndShowNotifications();
        const iv = setInterval(checkAndShowNotifications, 30000); // tiap 30s
        return () => clearInterval(iv);
      }
    });
  }, []);
  return null; // Komponen ini nggak nampilin UI apa-apa
}