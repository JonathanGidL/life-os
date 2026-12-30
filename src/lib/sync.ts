import { supabase } from './supabase';
import { db, withOutboxSuppressed } from './db';
import { v4 as uuidv4 } from 'uuid';

let isSyncing = false;
const nowIso = () => new Date().toISOString();
const eqJson = (a: any, b: any) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

async function syncSimpleTable(opts: {
  localTable: any;
  remoteTable: string;
  toRemote: (l: any) => any;
  fromRemote: (r: any) => any;
  localUpdated: (l: any) => string | undefined;
  remoteUpdated: (r: any) => string | undefined;
}) {
  const { localTable, remoteTable, toRemote, fromRemote, localUpdated, remoteUpdated } = opts;
  const { data: remoteRows, error } = await supabase.from(remoteTable).select('*');
  if (error) { console.warn(`[sync] pull ${remoteTable}:`, error.message); return; }

  const remoteMap = new Map((remoteRows || []).map((r: any) => [r.id, r]));
  const localRows = await localTable.toArray();

  const toPush: any[] = [];
  for (const l of localRows) {
    const r = remoteMap.get(l.id);
    const localTsVal = localUpdated(l);
    const lu = new Date(localTsVal || 0).getTime();
    const ru = r ? new Date(remoteUpdated(r) || 0).getTime() : 0;
    if (!r || (localTsVal && lu > ru)) toPush.push(toRemote(l));
  }
  
  let pushOk = true;
  if (toPush.length > 0) {
    const { error: pushErr } = await supabase.from(remoteTable).upsert(toPush, { onConflict: 'id' });
    if (pushErr) {
      console.warn(`[sync] push ${remoteTable}:`, pushErr.message);
      pushOk = false;
    }
  }

  if (pushOk) {
    const localAll = await localTable.toArray();
    const remoteIds = new Set((remoteRows || []).map((r: any) => r.id));
    const orphans = localAll.filter((l: any) => !remoteIds.has(l.id));
    if (orphans.length > 0) {
      await localTable.bulkDelete(orphans.map((o: any) => o.id));
    }
  }

  for (const r of remoteRows || []) {
    const l = await localTable.get(r.id);
    const ru = new Date(remoteUpdated(r) || r.created_at || 0).getTime();
    const lu = l ? new Date(localUpdated(l) || l.created_at || 0).getTime() : 0;
    if (!l || ru > lu) {
      await localTable.put(fromRemote(r));
    }
  }

  // cleanup orphan lokal (tidak ada di remote)
  const localAll = await localTable.toArray();
  const remoteIds = new Set((remoteRows || []).map((r: any) => r.id));
  const orphans = localAll.filter((l: any) => !remoteIds.has(l.id));
  if (orphans.length > 0) {
    await localTable.bulkDelete(orphans.map((o: any) => o.id));
  }
}

export async function syncFromCloud(forceReset = false) {
  if (isSyncing) return;
  isSyncing = true;
  try {
    // ===== ITEMS =====
    const pendingItems = await db.items.filter((i: any) => i.sync_status === 'pending').toArray();
    if (pendingItems.length > 0) {
      const ids = pendingItems.map((i: any) => i.id);
      const { data: remoteRows } = await supabase.from('items').select('*').in('id', ids);
      const remoteMap = new Map((remoteRows || []).map((r: any) => [r.id, r]));

      const toUpsert: any[] = [];
      const duplicates: any[] = [];

      for (const local of pendingItems as any[]) {
        const remote = remoteMap.get(local.id);
        const localTs = new Date(local.updated_at || 0).getTime();
        const remoteTs = remote ? new Date(remote.updated_at || 0).getTime() : 0;
        const diff = remote
          ? (remote.title !== local.title || remote.status !== local.status || !eqJson(remote.metadata, local.metadata))
          : false;

        if (remote && remoteTs > localTs && diff) {
          // conflict → simpan versi lokal sebagai duplicate, biarkan versi remote menang di original
          const dupId = uuidv4();
          const dup = {
            ...local,
            id: dupId,
            notion_id: null,
            title: `${local.title} (conflict copy)`,
            metadata: {
              ...(local.metadata || {}),
              _conflict: true,
              _conflictOf: local.id,
              _conflictRemote: {
                title: remote.title,
                status: remote.status,
                metadata: remote.metadata,
                updated_at: remote.updated_at,
              },
            },
            created_at: nowIso(),
            updated_at: nowIso(),
            sync_status: 'pending',
          };
          await db.items.add(dup as any);
          duplicates.push(dup);
          await db.items.update(local.id, { sync_status: undefined } as any);
        } else {
          const { sync_status, ...rest } = local;
          if (rest.metadata?._conflict) rest.notion_id = null;   // 🔥 sanitize copy lama
          toUpsert.push(rest);
        }
      }

      if (duplicates.length > 0) {
        for (const d of duplicates) {
          const { sync_status, ...rest } = d;
          toUpsert.push(rest);
        }
      }

      if (toUpsert.length > 0) {
        const { error } = await supabase.from('items').upsert(toUpsert);
        if (!error) {
          for (const local of pendingItems as any[]) {
            const cur = await db.items.get(local.id);
            const pushed = toUpsert.find((u: any) => u.id === local.id);
            if (cur && (cur as any).sync_status === 'pending') {
              if ((cur as any).gcal_event_id === pushed?.gcal_event_id) {
                await db.items.update(local.id, { sync_status: undefined } as any);
              }
              // else: biarkan pending — worker baru saja set gcal_event_id
            }
          }
          for (const d of duplicates) {
            await db.items.update(d.id, { sync_status: undefined } as any);
          }
        } else {
          console.warn('[sync] push items:', error.message);
        }
      }
    }

    // Pull items
    let cloudItems: any[] = [];
    let from = 0;
    const pageSize = 1000;
    while (true) {
      const { data, error: pageErr } = await supabase
        .from('items')
        .select('*')
        .range(from, from + pageSize - 1);
      if (pageErr) throw pageErr;
      if (!data || data.length === 0) break;
      cloudItems.push(...data);
      if (data.length < pageSize) break;
      from += pageSize;
    }

    const pendingNow = await db.items.filter((i: any) => i.sync_status === 'pending').toArray();
    const pendingIds = new Set(pendingNow.map((i: any) => i.id));
    const cloudList = cloudItems || [];
    const remoteIds = new Set(cloudList.map((i: any) => i.id));

    // hapus orphan lokal: tidak ada di remote & bukan pending → buang
    const localAll = await db.items.toArray();
    const orphans = localAll.filter(
      (l: any) => !remoteIds.has(l.id) && !pendingIds.has(l.id)
    );
    if (orphans.length > 0) {
      await db.items.bulkDelete(orphans.map((o: any) => o.id));
    }

    if (cloudList.length > 0) {
      const clean = cloudList
        .filter((i: any) => !pendingIds.has(i.id))
        .map((i: any) => ({ ...i, is_all_day: i.is_all_day || false }));
      await withOutboxSuppressed(async () => {
        await db.items.bulkPut(clean);
      });
    }

    // ===== CATEGORIES =====
    await syncSimpleTable({
      localTable: db.categories,
      remoteTable: 'categories',
      toRemote: (c: any) => ({
        id: c.id,
        name: c.name,
        color: c.color,
        gcal_id: c.gcalId || null,
        created_at: c.created_at,
        updated_at: c.updated_at || c.created_at || nowIso(),
      }),
      fromRemote: (r: any) => ({
        id: r.id,
        name: r.name,
        color: r.color || '#3B82F6',
        gcalId: r.gcal_id || undefined,
        created_at: r.created_at || nowIso(),
        updated_at: r.updated_at || r.created_at,
      }),
      localUpdated: (c: any) => c.updated_at,
      remoteUpdated: (r: any) => r.updated_at,
    });

    // ===== FIELDS =====
    await syncSimpleTable({
      localTable: db.fields,
      remoteTable: 'fields',
      toRemote: (f: any) => ({
        id: f.id, category_name: f.categoryName, name: f.name, type: f.type,
        options: f.options || [], option_colors: f.optionColors || {},
        formula_type: f.formulaType || null,
        formula_expression: f.formulaExpression || null,
        status_groups: f.statusGroups || {},
        created_at: f.created_at, updated_at: f.updated_at || f.created_at || nowIso(),
      }),
      fromRemote: (r: any) => ({
        id: r.id, categoryName: r.category_name, name: r.name, type: r.type,
        options: r.options || [], optionColors: r.option_colors || {},
        formulaType: r.formula_type || undefined,
        formulaExpression: r.formula_expression || undefined,
        statusGroups: r.status_groups || undefined,
        created_at: r.created_at || nowIso(), updated_at: r.updated_at || r.created_at,
      }),
      localUpdated: (f: any) => f.updated_at,
      remoteUpdated: (r: any) => r.updated_at,
    });

    // ===== NOTE LABELS =====
    await syncSimpleTable({
      localTable: db.noteLabels,
      remoteTable: 'note_labels',
      toRemote: (l: any) => ({
        id: l.id, name: l.name, color: l.color,
        created_at: l.created_at, updated_at: l.updated_at || l.created_at || nowIso(),
      }),
      fromRemote: (r: any) => ({
        id: r.id, name: r.name, color: r.color || '#3B82F6',
        created_at: r.created_at || nowIso(), updated_at: r.updated_at || r.created_at,
      }),
      localUpdated: (l: any) => l.updated_at,
      remoteUpdated: (r: any) => r.updated_at,
    });

    // ===== TASK LABELS =====
    await syncSimpleTable({
      localTable: db.taskLabels,
      remoteTable: 'task_labels',
      toRemote: (l: any) => ({
        id: l.id,
        name: l.name,
        color: l.color,
        gcal_id: l.gcalId || null,
        created_at: l.created_at,
        updated_at: l.updated_at || l.created_at || nowIso(),
      }),
      fromRemote: (r: any) => ({
        id: r.id,
        name: r.name,
        color: r.color || '#3B82F6',
        gcalId: r.gcal_id || undefined,
        created_at: r.created_at || nowIso(),
        updated_at: r.updated_at || r.created_at,
      }),
      localUpdated: (l: any) => l.updated_at,
      remoteUpdated: (r: any) => r.updated_at,
    });

    localStorage.setItem('orbit-last-sync', nowIso());
    window.dispatchEvent(new CustomEvent('orbit:sync'));
  } catch (e) {
    console.error('[sync] error:', e);
  } finally {
    isSyncing = false;
  }
}

export function subscribeRealtimeSync() {
  const channel = supabase
    .channel('orbit-realtime-sync')
    .on('postgres_changes', { event: '*', schema: 'public', table: 'items' }, async (payload) => {
      try {
        if (payload.eventType === 'INSERT' || payload.eventType === 'UPDATE') {
          const remote = payload.new as any;
          const local = await db.items.get(remote.id);
          if (local?.sync_status === 'pending') return;
          await withOutboxSuppressed(async () => {
            await db.items.put({ ...remote, is_all_day: remote.is_all_day || false });
          });
          if ((remote as any).reminder_ack_at && navigator.serviceWorker?.controller) {
            const tag = `reminder-${remote.id}-${(remote as any).reminder_at || ''}`;
            navigator.serviceWorker.controller.postMessage({ type: 'close-reminder', tag });
          }
        } else if (payload.eventType === 'DELETE') {
          await withOutboxSuppressed(async () => {
            await db.items.delete((payload.old as any).id);
          });
        }
      } catch {}
    })
    .on('postgres_changes', { event: '*', schema: 'public', table: 'categories' }, async (payload) => {
      try {
        if (payload.eventType === 'INSERT' || payload.eventType === 'UPDATE') {
          const r = payload.new as any;
          const local = await db.categories.get(r.id);
          const ru = new Date(r.updated_at || 0).getTime();
          const lu = local ? new Date((local as any).updated_at || (local as any).created_at || 0).getTime() : 0;
          if (!local || ru >= lu) {
            await db.categories.put({
              id: r.id, name: r.name, color: r.color || '#3B82F6',
              gcalId: r.gcal_id || undefined, created_at: r.created_at,
              updated_at: r.updated_at || r.created_at,
            } as any);
          }
        } else if (payload.eventType === 'DELETE') {
          await db.categories.delete((payload.old as any).id);
        }
      } catch {}
    })
    .on('postgres_changes', { event: '*', schema: 'public', table: 'fields' }, async (payload) => {
      try {
        if (payload.eventType === 'INSERT' || payload.eventType === 'UPDATE') {
          const f = payload.new as any;
          const local = await db.fields.get(f.id);
          const ru = new Date(f.updated_at || 0).getTime();
          const lu = local ? new Date((local as any).updated_at || (local as any).created_at || 0).getTime() : 0;
          if (!local || ru >= lu) {
            await db.fields.put({
              id: f.id, categoryName: f.category_name, name: f.name, type: f.type,
              options: f.options || [], optionColors: f.option_colors || {},
              formulaType: f.formula_type || undefined,
              formulaExpression: f.formula_expression || undefined,
              statusGroups: f.status_groups || undefined,
              created_at: f.created_at, updated_at: f.updated_at || f.created_at,
            } as any);
          }
        } else if (payload.eventType === 'DELETE') {
          await db.fields.delete((payload.old as any).id);
        }
      } catch {}
    })
    .on('postgres_changes', { event: '*', schema: 'public', table: 'note_labels' }, async (payload) => {
      try {
        if (payload.eventType === 'INSERT' || payload.eventType === 'UPDATE') {
          const l = payload.new as any;
          const local = await db.noteLabels.get(l.id);
          const ru = new Date(l.updated_at || 0).getTime();
          const lu = local ? new Date((local as any).updated_at || (local as any).created_at || 0).getTime() : 0;
          if (!local || ru >= lu) {
            await db.noteLabels.put({
              id: l.id, name: l.name, color: l.color || '#3B82F6',
              created_at: l.created_at || nowIso(), updated_at: l.updated_at || l.created_at,
            } as any);
          }
        } else if (payload.eventType === 'DELETE') {
          await db.noteLabels.delete((payload.old as any).id);
        }
      } catch {}
    })
    .on('postgres_changes', { event: '*', schema: 'public', table: 'task_labels' }, async (payload) => {
      try {
        if (payload.eventType === 'INSERT' || payload.eventType === 'UPDATE') {
          const l = payload.new as any;
          const local = await db.taskLabels.get(l.id);
          const ru = new Date(l.updated_at || 0).getTime();
          const lu = local ? new Date((local as any).updated_at || (local as any).created_at || 0).getTime() : 0;
          if (!local || ru >= lu) {
            await db.taskLabels.put({
              id: l.id, name: l.name, color: l.color || '#3B82F6',
              created_at: l.created_at || nowIso(), updated_at: l.updated_at || l.created_at,
            } as any);
          }
        } else if (payload.eventType === 'DELETE') {
          await db.taskLabels.delete((payload.old as any).id);
        }
      } catch {}
    })
    .subscribe();

  return channel;
}

export async function softDeleteItem(id: string) {
  const now = nowIso();
  await db.items.update(id, { deleted_at: now, updated_at: now, sync_status: 'pending' } as any);
  syncFromCloud();
}