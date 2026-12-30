import { db } from './db';

const SPECIAL = ['birthday', 'workingLocation', 'outOfOffice', 'focusTime', 'fromGmail'];

export async function requeueGCal(): Promise<number> {
  const cats = await db.categories.toArray();
  const labels = await db.taskLabels.toArray();

  const catMap = new Map<string, string>(
    cats
      .filter((c): c is typeof c & { gcalId: string } => !!c.gcalId && c.name !== 'GCAL')
      .map((c) => [c.name.toUpperCase(), c.gcalId])
  );
  const labelMap = new Map<string, string>(
    labels
      .filter((l): l is typeof l & { gcalId: string } => !!l.gcalId)
      .map((l) => [l.name.toUpperCase(), l.gcalId])
  );
  const anyTaskCal: string | undefined = labels.find((l) => l.gcalId)?.gcalId || undefined;

  const items = await db.items.toArray();
  const existingOutbox = await db.gcalOutbox.toArray();
  const queuedIds = new Set(existingOutbox.map((o) => o.itemId));

  let queued = 0;

  for (const item of items) {
    if (item.deleted_at) continue;
    if (item.type !== 'event' && item.type !== 'task') continue;
    if (!item.start_time) continue;
    if (item.is_project) continue;
    if (item.category === 'GCAL') continue;
    if (item.metadata?.eventType && SPECIAL.includes(item.metadata.eventType)) continue;

    let expectedCalId: string | undefined;
    if (item.type === 'task') {
      expectedCalId = (labelMap.get((item.category || '').toUpperCase()) || anyTaskCal) || undefined;
    } else {
      expectedCalId = catMap.get((item.category || '').toUpperCase()) || undefined;
    }

    if (!expectedCalId) continue;

    const needsSync = !item.gcal_event_id || item.gcal_calendar_id !== expectedCalId;
    if (!needsSync) continue;
    if (queuedIds.has(item.id)) continue;

    await db.gcalOutbox.add({
      id: crypto.randomUUID(),
      action: item.gcal_event_id ? 'push' : 'create',
      itemId: item.id,
      createdAt: new Date().toISOString(),
    });
    queuedIds.add(item.id);
    queued++;
  }

  if (queued > 0) {
    window.dispatchEvent(new Event('orbit:sync'));
  }

  return queued;
}