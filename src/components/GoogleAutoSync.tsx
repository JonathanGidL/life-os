'use client';

import { useEffect, useRef } from 'react';
import { syncFromCloud } from '@/lib/sync';

export default function GoogleAutoSync() {
  const runningRef = useRef(false);

  useEffect(() => {
    const doPull = async () => {
      if (runningRef.current) return;
      if (typeof navigator !== 'undefined' && !navigator.onLine) return;
      runningRef.current = true;
      try {
        const res = await fetch('/api/sync/gcal', { cache: 'no-store' });
        if (res.ok) {
          const data = await res.json();
          if (data.success) {
            await syncFromCloud();
            localStorage.setItem('orbit-last-gcal-sync', new Date().toISOString());
            window.dispatchEvent(new CustomEvent('orbit:sync'));
          }
        }
      } catch (e) {
        // diam — mungkin offline / belum login
      }
      runningRef.current = false;
    };

    doPull();
    const iv = setInterval(doPull, 1 * 60 * 1000); // tiap 1 menit
    const onFocus = () => doPull();
    const onOnline = () => doPull();
    window.addEventListener('focus', onFocus);
    window.addEventListener('online', onOnline);
    return () => {
      clearInterval(iv);
      window.removeEventListener('focus', onFocus);
      window.removeEventListener('online', onOnline);
    };
  }, []);

  return null;
}