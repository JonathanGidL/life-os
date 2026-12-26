'use client';
import { useEffect } from 'react';
import { db } from '@/lib/db';
import { syncFromCloud } from '@/lib/sync';   // <-- tambah

export default function GCalOutboxWorker() {
  useEffect(() => {
    let running = false;
    const drain = async () => {
      if (running) return;
      if (typeof navigator !== 'undefined' && !navigator.onLine) return;
      running = true;
      try {
        const queue = await db.gcalOutbox.orderBy('createdAt').limit(20).toArray();
        for (const o of queue) {
          try {
            const item = await db.items.get(o.itemId);
            if (!item) { await db.gcalOutbox.delete(o.id); continue; }
            if (item.deleted_at && o.action !== 'delete') {
              await db.gcalOutbox.delete(o.id); continue;
            }
            if (o.action === 'delete') {
              if (item.gcal_event_id) {
                await fetch('/api/sync/delete-event', {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({ eventId: item.gcal_event_id, calendarId: item.gcal_calendar_id }),
                });
              }
              await db.gcalOutbox.delete(o.id);
              continue;
            }

            const cat = await db.categories.where('name').equals(item.category || '').first();
            const calId = item.gcal_calendar_id || cat?.gcalId || 'primary';
            const isAllDay = item.is_all_day || (item.start_time || '').length === 10;

            const SPECIAL_TYPES = ['birthday', 'workingLocation', 'outOfOffice', 'focusTime'];
            if (item.metadata?.eventType && SPECIAL_TYPES.includes(item.metadata.eventType)) {
              await db.gcalOutbox.delete(o.id);
              continue;
            }

            const payload = {
              title: item.title || 'Untitled',
              start_time: item.start_time,
              end_time: item.end_time || item.start_time,
              description: item.metadata?.Notes || '',
              calendarId: calId,
              gcalEventId: o.action === 'push' ? item.gcal_event_id : undefined,
              isAllDay,
              recurrence: item.recurrence || null,
              orbitId: item.id,                       // <-- tambah
            };

            if (!payload.start_time) { await db.gcalOutbox.delete(o.id); continue; }

            const res = await fetch('/api/sync/push-event', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify(payload),
            });
            const data = await res.json();
            if (!data.success) { break; }

            if (data.gcalEventId && data.gcalEventId !== item.gcal_event_id) {
              await db.items.update(item.id, {
                gcal_event_id: data.gcalEventId,
                gcal_calendar_id: calId,
                sync_status: 'pending',            // <-- FIX utama
                updated_at: new Date().toISOString(),
              });
              syncFromCloud();                     // <-- trigger push balik
            }

            await db.gcalOutbox.delete(o.id);
          } catch (e) {
            console.error('[outbox] error:', e);
            break;
          }
        }
      } finally {
        running = false;
      }
    };

    drain().catch((e) => console.error('[outbox] drain failed:', e));
    const iv = setInterval(drain, 8000);
    const onOnline = () => drain();
    const onSync = () => drain();
    window.addEventListener('online', onOnline);
    window.addEventListener('orbit:sync', onSync);
    return () => {
      clearInterval(iv);
      window.removeEventListener('online', onOnline);
      window.removeEventListener('orbit:sync', onSync);
    };
  }, []);
  return null;
}