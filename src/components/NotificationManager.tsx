'use client';
import { useEffect, useState } from 'react';
import { db, type Item } from '@/lib/db';
import { checkAndShowNotifications } from '@/lib/notifications';

export default function NotificationManager() {
  const [missed, setMissed] = useState<Item[]>([]);

  const checkMissed = async () => {
    const now = Date.now();
    const items = await db.items
      .filter((i) =>
        !i.deleted_at &&
        !!i.reminder_at &&
        !i.reminder_ack_at &&
        new Date(i.reminder_at).getTime() <= now &&
        now - new Date(i.reminder_at).getTime() < 24 * 60 * 60 * 1000
      )
      .toArray();
    setMissed(items);
  };

  useEffect(() => {
    const run = () => { checkMissed(); checkAndShowNotifications().catch(() => {}); };
    run();
    const onFocus = () => run();
    const onVis = () => { if (document.visibilityState === 'visible') run(); };
    const onOnline = () => run();
    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onVis);
    window.addEventListener('online', onOnline);
    const iv = setInterval(run, 30 * 1000);
    return () => {
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onVis);
      window.removeEventListener('online', onOnline);
      clearInterval(iv);
    };
  }, []);

  const ack = async (item: Item) => {
    const now = new Date().toISOString();
    await db.items.update(item.id, {
      reminder_ack_at: now,
      reminder_sent_at: now,
      updated_at: now,
      sync_status: 'pending',
    });
    await fetch('/api/reminders/ack', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ itemId: item.id }),
    });
    checkMissed();
  };

  if (missed.length === 0) return null;

  return (
    <div className="fixed bottom-4 right-4 z-[10000] bg-amber-950/95 border border-amber-500/50 rounded-xl p-4 shadow-2xl max-w-sm">
      <p className="text-sm font-bold text-amber-300 mb-2">
        ⚠️ {missed.length} reminder terlewat
      </p>
      {missed.slice(0, 3).map((m) => (
        <div key={m.id} className="flex items-center justify-between gap-2 mb-2">
          <span className="text-xs text-zinc-200 truncate">{m.title}</span>
          <button
            onClick={() => ack(m)}
            className="text-[10px] bg-emerald-600 hover:bg-emerald-500 text-white px-2 py-1 rounded"
          >
            Selesai
          </button>
        </div>
      ))}
    </div>
  );
}