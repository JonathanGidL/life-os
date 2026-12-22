import { supabase } from './supabase';
import { db } from './db';

let isSyncing = false;

export async function syncFromCloud(forceReset = false) {
  if (isSyncing) return;
  isSyncing = true;

  try {
    // 1. Push pending items
    const pendingItems = await db.items.filter((i: any) => i.sync_status === 'pending').toArray();
    if (pendingItems.length > 0) {
      const clean = pendingItems.map(({ sync_status, ...rest }) => rest);
      const { error } = await supabase.from('items').upsert(clean);
      if (!error) {
        for (const it of pendingItems) await db.items.update(it.id, { sync_status: undefined } as any);
      }
    }

    // 2. Push categories
    const localCats = await db.categories.toArray();
    if (localCats.length > 0) {
      for (const c of localCats) {
        await supabase.from('categories').delete().eq('name', c.name).neq('id', c.id);
      }
      const payload = localCats.map((c) => ({
        id: c.id, name: c.name, color: c.color, gcal_id: c.gcalId || null, created_at: c.created_at,
      }));
      await supabase.from('categories').upsert(payload, { onConflict: 'id' });
    }

    // 3. Push fields
    const localFields = await db.fields.toArray();
    if (localFields.length > 0) {
      const payload = localFields.map((f) => ({
        id: f.id, category_name: f.categoryName, name: f.name, type: f.type,
        options: f.options || [], option_colors: f.optionColors || {},
        formula_type: f.formulaType || null, formula_expression: f.formulaExpression || null,
        created_at: f.created_at,
      }));
      await supabase.from('fields').upsert(payload, { onConflict: 'id' });
    }

    // 3b. Push note labels
    const localLabels = await db.noteLabels.toArray();
    if (localLabels.length > 0) {
      const payload = localLabels.map((l) => ({
        id: l.id, name: l.name, color: l.color, created_at: l.created_at,
      }));
      await supabase.from('note_labels').upsert(payload, { onConflict: 'id' });
    }

    const localTaskLabels = await db.taskLabels.toArray();
    if (localTaskLabels.length > 0) {
      const payload = localTaskLabels.map((l) => ({
        id: l.id, name: l.name, color: l.color, created_at: l.created_at,
      }));
      await supabase.from('task_labels').upsert(payload, { onConflict: 'id' });
    }

    // 4. Pull items
    const { data: cloudItems, error: itemsError } = await supabase.from('items').select('*');
    if (itemsError) throw itemsError;

    if (cloudItems && cloudItems.length > 0) {
      const pendingIds = new Set(pendingItems.map((i) => i.id));
      const clean = cloudItems
        .filter((i) => !pendingIds.has(i.id))
        .map((i) => ({ ...i, is_all_day: i.is_all_day || false }));

      if (forceReset) {
        const pendingNow = await db.items.filter((i: any) => i.sync_status === 'pending').toArray();
        const pendingIdsNow = new Set(pendingNow.map((i) => i.id));
        const localAll = await db.items.toArray();
        const toDelete = localAll.filter((i) => !pendingIdsNow.has(i.id)).map((i) => i.id);
        if (toDelete.length > 0) await db.items.bulkDelete(toDelete);
      }
      await db.items.bulkPut(clean);
    }

    // 5. Pull categories
    const { data: cloudCats } = await supabase.from('categories').select('*');
    if (cloudCats && cloudCats.length > 0) {
      await db.categories.bulkPut(cloudCats.map((c) => ({
        id: c.id, name: c.name, color: c.color || '#3B82F6',
        gcalId: c.gcal_id || undefined, created_at: c.created_at || new Date().toISOString(),
      })));
    }

    // 6. Pull fields
    const { data: cloudFields } = await supabase.from('fields').select('*');
    if (cloudFields && cloudFields.length > 0) {
      await db.fields.bulkPut(cloudFields.map((f) => ({
        id: f.id, categoryName: f.category_name, name: f.name, type: f.type,
        options: f.options || [], optionColors: f.option_colors || {},
        formulaType: f.formula_type || undefined,
        formulaExpression: f.formula_expression || undefined,
        created_at: f.created_at || new Date().toISOString(),
      })));
    }

    // 6b. Pull note labels
    const { data: cloudLabels } = await supabase.from('note_labels').select('*');
    if (cloudLabels && cloudLabels.length > 0) {
      await db.noteLabels.bulkPut(cloudLabels.map((l) => ({
        id: l.id, name: l.name, color: l.color || '#3B82F6',
        created_at: l.created_at || new Date().toISOString(),
      })));
    }

    const { data: cloudTaskLabels } = await supabase.from('task_labels').select('*');
    if (cloudTaskLabels && cloudTaskLabels.length > 0) {
      await db.taskLabels.bulkPut(cloudTaskLabels.map((l) => ({
        id: l.id, name: l.name, color: l.color || '#3B82F6',
        created_at: l.created_at || new Date().toISOString(),
      })));
    }
  } catch (e) {
    console.error('Sync error:', e);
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
          await db.items.put({ ...remote, is_all_day: remote.is_all_day || false });
        } else if (payload.eventType === 'DELETE') {
          await db.items.delete((payload.old as any).id);
        }
      } catch {}
    })
    .on('postgres_changes', { event: '*', schema: 'public', table: 'categories' }, async (payload) => {
      try {
        if (payload.eventType === 'INSERT' || payload.eventType === 'UPDATE') {
          const r = payload.new as any;
          await db.categories.put({
            id: r.id, name: r.name, color: r.color || '#3B82F6',
            gcalId: r.gcal_id || undefined, created_at: r.created_at,
          });
        } else if (payload.eventType === 'DELETE') {
          await db.categories.delete((payload.old as any).id);
        }
      } catch {}
    })
    .on('postgres_changes', { event: '*', schema: 'public', table: 'fields' }, async (payload) => {
      try {
        if (payload.eventType === 'INSERT' || payload.eventType === 'UPDATE') {
          const f = payload.new as any;
          await db.fields.put({
            id: f.id, categoryName: f.category_name, name: f.name, type: f.type,
            options: f.options || [], optionColors: f.option_colors || {},
            formulaType: f.formula_type || undefined,
            formulaExpression: f.formula_expression || undefined,
            created_at: f.created_at,
          });
        } else if (payload.eventType === 'DELETE') {
          await db.fields.delete((payload.old as any).id);
        }
      } catch {}
    })
    .on('postgres_changes', { event: '*', schema: 'public', table: 'note_labels' }, async (payload) => {
      try {
        if (payload.eventType === 'INSERT' || payload.eventType === 'UPDATE') {
          const l = payload.new as any;
          await db.noteLabels.put({
            id: l.id, name: l.name, color: l.color || '#3B82F6',
            created_at: l.created_at || new Date().toISOString(),
          });
        } else if (payload.eventType === 'DELETE') {
          await db.noteLabels.delete((payload.old as any).id);
        }
      } catch {}
    })
    .on('postgres_changes', { event: '*', schema: 'public', table: 'task_labels' }, async (payload) => {
      try {
        if (payload.eventType === 'INSERT' || payload.eventType === 'UPDATE') {
          const l = payload.new as any;
          await db.taskLabels.put({
            id: l.id, name: l.name, color: l.color || '#3B82F6',
            created_at: l.created_at || new Date().toISOString(),
          });
        } else if (payload.eventType === 'DELETE') {
          await db.taskLabels.delete((payload.old as any).id);
        }
      } catch {}
    })
    .subscribe();

  return channel;
}

export async function softDeleteItem(id: string) {
  const now = new Date().toISOString();
  await db.items.update(id, { deleted_at: now, updated_at: now, sync_status: 'pending' } as any);
  syncFromCloud();
}