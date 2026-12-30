'use client';
import { useEffect } from 'react';
import { db } from '@/lib/db';
import { syncFromCloud } from '@/lib/sync';   // <-- tambah

export default function GCalOutboxWorker() {
  useEffect(() => {
    let running = false;
    const drain = async () => {
      console.log('[outbox] tick', { running, online: navigator.onLine });
      if (running) return;
      running = true;
      try {
        const queue = await db.gcalOutbox.orderBy('createdAt').limit(20).toArray();
        console.log('[outbox] queue length:', queue.length);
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

            const isTask = item.type === 'task';
            let calId = item.gcal_calendar_id || undefined;

            if (!calId && isTask) {
              const anyTaskCal = (await db.taskLabels.toArray()).find((l) => l.gcalId)?.gcalId;
              calId = anyTaskCal || undefined;
            } else if (!calId) {
              const cat = await db.categories.where('name').equals(item.category || '').first()
                || (await db.categories.toArray()).find(c => c.name.toUpperCase() === (item.category || '').toUpperCase());
              calId = cat?.gcalId || undefined;
            }

            if (!calId) {
              console.warn(`[outbox] Tidak ada gcalId untuk kategori "${item.category}" (${item.type}); skip.`);
              await db.gcalOutbox.delete(o.id);
              continue;
            }

            const hasTaskTime = !!(item.metadata?.todo_time || item.metadata?.due_time);
            const isAllDay = isTask
              ? (!hasTaskTime || item.is_all_day || (item.start_time || '').length === 10)
              : (item.is_all_day || (item.start_time || '').length === 10);

            let endTime = item.end_time;
            if (!endTime && item.start_time && !isAllDay) {
              endTime = new Date(new Date(item.start_time).getTime() + 60 * 60 * 1000).toISOString();
            }

            const descParts = [];
            if (item.metadata?.Notes) descParts.push(item.metadata.Notes);
            if (isTask) {
              descParts.push(`Status: ${item.status || 'Not Started'}`);
              if (item.priority) descParts.push(`Priority: ${item.priority}`);
            }

            const payload = {
              title: item.title || 'Untitled',
              start_time: item.start_time,
              end_time: endTime || item.start_time,
              description: descParts.join('\n'),
              calendarId: calId,
              gcalEventId: o.action === 'push' ? item.gcal_event_id : undefined,
              oldCalendarId: item.gcal_calendar_id || (item.gcal_event_id ? 'primary' : undefined),
              isAllDay,
              recurrence: item.recurrence || null,
              orbitId: item.id,
            };

            if (!payload.start_time) { await db.gcalOutbox.delete(o.id); continue; }

            const res = await fetch('/api/sync/push-event', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify(payload),
            });
            const data = await res.json();
            console.log('[outbox] pushed', item.title, res.status, data);
            if (!data.success) { break; }

            if (data.gcalEventId && (data.gcalEventId !== item.gcal_event_id || calId !== item.gcal_calendar_id)) {
              await db.items.update(item.id, {
                gcal_event_id: data.gcalEventId,
                gcal_calendar_id: calId,
                sync_status: 'pending',
                updated_at: new Date().toISOString(),
              });
              syncFromCloud();
            }

            await db.gcalOutbox.delete(o.id);
          } catch (e) {
            console.error('[outbox] item error:', e);
            break;
          }
        }
      } catch (e) {
        console.error('[outbox] drain failed:', e);
      } finally {
        running = false;
      }
    };

    (window as any).__drainOutbox = drain;
    drain();
    const iv = setInterval(drain, 8000);
    const onOnline = () => drain();
    const onSync = () => drain();
    window.addEventListener('online', onOnline);
    window.addEventListener('orbit:sync', onSync);

    return () => {
      clearInterval(iv);
      window.removeEventListener('online', onOnline);
      window.removeEventListener('orbit:sync', onSync);
      delete (window as any).__drainOutbox;
    };
  }, []);
  return null;
}