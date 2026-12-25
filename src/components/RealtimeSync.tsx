'use client';

import { useEffect } from 'react';
import { subscribeRealtimeSync, syncFromCloud } from '@/lib/sync';

export default function RealtimeSync() {
  useEffect(() => {
    const channel = subscribeRealtimeSync();
    const doSync = () => { syncFromCloud().catch(() => {}); };
    const onFocus = () => doSync();
    const onVis = () => { if (document.visibilityState === 'visible') doSync(); };
    const onOnline = () => doSync();

    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onVis);
    window.addEventListener('online', onOnline);
    const iv = setInterval(doSync, 30000);
    doSync();

    return () => {
      channel?.unsubscribe?.();
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onVis);
      window.removeEventListener('online', onOnline);
      clearInterval(iv);
    };
  }, []);
  return null;
}

navigator.serviceWorker?.addEventListener('controllerchange', () => {
  window.location.reload();
});