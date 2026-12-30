import Dexie, { type Table } from 'dexie';
import { v4 as uuidv4      } from 'uuid';

export interface RecurrenceRule {
  frequency: 'day' | 'week' | 'month' | 'year';
  interval: number;
  byWeekday?: number[];
  ends?: { type: 'never' | 'on' | 'after'; date?: string; count?: number };
}

export interface Item {
  id: string;
  notion_id?: string | null;
  title: string;
  content?: string | null;
  type: 'event' | 'task' | 'note';
  parent_id?: string | null;
  is_project?: boolean;
  recurrence?: RecurrenceRule | null;
  category: string;
  status: string;
  priority: string;
  start_time?: string | null;
  end_time?: string | null;
  is_all_day: boolean;
  metadata: any;
  created_at: string;
  updated_at: string;
  deleted_at?: string | null;
  reminder_at?: string | null;
  reminder_sent_at?: string | null;
  reminder_ack_at?: string | null;
  sync_status?: 'pending' | 'synced';
  gcal_event_id?: string | null;
  gcal_calendar_id?: string | null;
}

export interface Category {
  id: string;
  name: string;
  color: string;
  gcalId?: string | null;
  created_at: string;
  updated_at?: string;
}

export interface Field {
  id: string;
  categoryName: string;
  name: string;
  type: 'text' | 'long_text' | 'number' | 'select' | 'multi_select'
        | 'status' | 'date' | 'datetime' | 'checkbox' | 'url' | 'email'
        | 'phone' | 'formula';
  options?: string[];
  optionColors?: Record<string, string>;
  formulaType?: 'days_left' | 'grade' | 'custom';
  formulaExpression?: string;
  statusGroups?: {
    todo?: string[];
    inProgress?: string[];
    complete?: string[];
  };
  created_at: string;
  updated_at?: string;
}

export interface TaskLabel {
  id: string;
  name: string;
  color: string;
  gcalId?: string | null;
  created_at: string;
  updated_at?: string;
}

export interface NoteLabel {
  id: string;
  name: string;
  color: string;
  created_at: string;
  updated_at?: string;
}

const OLD = '2020-01-01T00:00:00.000Z';

const DEFAULT_CATEGORIES: Category[] = [
  { id: 'cat-tests', name: 'TESTS', color: '#F43F5E', created_at: OLD, updated_at: OLD },
  { id: 'cat-assignments', name: 'ASSIGNMENTS', color: '#F59E0B', created_at: OLD, updated_at: OLD },
  { id: 'cat-clubs', name: 'CLUBS & ACTS', color: '#A855F7', created_at: OLD, updated_at: OLD },
  { id: 'cat-comps', name: 'TO & COMPS', color: '#10B981', created_at: OLD, updated_at: OLD },
  { id: 'cat-trainings', name: 'TRAININGS', color: '#3B82F6', created_at: OLD, updated_at: OLD },
  { id: 'cat-gcal', name: 'GCAL', color: '#A78BFA', created_at: OLD, updated_at: OLD },
];

export interface GCalOutboxItem {
  id: string;
  action: 'create' | 'push' | 'delete';
  itemId: string;
  createdAt: string;
}

export class LifeOSDatabase extends Dexie {
  items!: Table<Item, string>;
  categories!: Table<Category, string>;
  fields!: Table<Field, string>;
  noteLabels!: Table<NoteLabel, string>;
  taskLabels!: Table<TaskLabel, string>;
  gcalOutbox!: Table<GCalOutboxItem, string>;

  constructor() {
    super('LifeOSDatabase');

    this.version(1).stores({
      items: 'id, type, category, status, start_time, notion_id, gcal_event_id',
    });

    this.version(2).stores({
      items: 'id, type, category, status, start_time, notion_id, gcal_event_id',
      categories: 'id, name',
      fields: 'id, categoryName',
    }).upgrade(async (tx) => {
      const count = await tx.table('categories').count();
      if (count === 0) {
        await tx.table('categories').bulkAdd(DEFAULT_CATEGORIES);
      }
    });

    this.version(3).stores({
      items: 'id, type, category, status, start_time, notion_id, gcal_event_id',
      categories: 'id, name',
      fields: 'id, categoryName',
      noteLabels: 'id, name',
    }).upgrade(async (tx) => {
      // Migrasi: semua notes pindah dari 'GENERAL'/kategori apa pun ke sentinel '__note'
      const all = await tx.table('items').toArray();
      for (const it of all) {
        if (it.type === 'note' && it.category !== '__note') {
          await tx.table('items').update(it.id, { category: '__note' });
        }
      }
    });

    this.version(4).stores({
      items: 'id, type, category, status, start_time, notion_id, gcal_event_id',
      categories: 'id, name',
      fields: 'id, categoryName',
      noteLabels: 'id, name',
      taskLabels: 'id, name',
    });

    this.version(5).stores({
      items: 'id, type, category, status, start_time, notion_id, gcal_event_id',
      categories: 'id, name',
      fields: 'id, categoryName',
      noteLabels: 'id, name',
      taskLabels: 'id, name',
      gcalOutbox: 'id, itemId',
    });

    this.on('populate', () => {
      this.categories.bulkAdd(DEFAULT_CATEGORIES);
    });
  }
}

export const db = new Dexie('LifeOSDatabase') as LifeOSDatabase;

db.version(1).stores({
  items: 'id, type, category, status, start_time, notion_id, gcal_event_id',
});

db.version(2).stores({
  items: 'id, type, category, status, start_time, notion_id, gcal_event_id',
  categories: 'id, name',
  fields: 'id, categoryName',
}).upgrade(async (tx) => {
  const count = await tx.table('categories').count();
  if (count === 0) {
    await tx.table('categories').bulkAdd(DEFAULT_CATEGORIES);
  }
});

db.version(3).stores({
  items: 'id, type, category, status, start_time, notion_id, gcal_event_id',
  categories: 'id, name',
  fields: 'id, categoryName',
  noteLabels: 'id, name',
}).upgrade(async (tx) => {
  const all = await tx.table('items').toArray();
  for (const it of all) {
    if (it.type === 'note' && it.category !== '__note') {
      await tx.table('items').update(it.id, { category: '__note' });
    }
  }
});

db.version(4).stores({
  items: 'id, type, category, status, start_time, notion_id, gcal_event_id',
  categories: 'id, name',
  fields: 'id, categoryName',
  noteLabels: 'id, name',
  taskLabels: 'id, name',
});

db.version(5).stores({
  items: 'id, type, category, status, start_time, notion_id, gcal_event_id',
  categories: 'id, name',
  fields: 'id, categoryName',
  noteLabels: 'id, name',
  taskLabels: 'id, name',
  gcalOutbox: 'id, itemId',
});

db.version(6).stores({
  items: 'id, type, category, status, start_time, notion_id, gcal_event_id',
  categories: 'id, name',
  fields: 'id, categoryName',
  noteLabels: 'id, name',
  taskLabels: 'id, name',
  gcalOutbox: 'id, itemId, createdAt',
});

// ===== Auto-stamp updated_at supaya sync antar device bekerja =====
function attachUpdatedAtHooks(tbl: any) {
  tbl.hook('creating', (_pk: any, obj: any) => {
    if (!obj.updated_at) obj.updated_at = new Date().toISOString();
  });
  tbl.hook('updating', (mods: any) => {
    if (mods.updated_at !== undefined) return mods;
    return { ...mods, updated_at: new Date().toISOString() };
  });
}
attachUpdatedAtHooks(db.categories);
attachUpdatedAtHooks(db.fields);
attachUpdatedAtHooks(db.noteLabels);
attachUpdatedAtHooks(db.taskLabels);
attachUpdatedAtHooks(db.items);

db.on('populate', () => {
  db.categories.bulkAdd(DEFAULT_CATEGORIES);
});

// ===== GCal outbox hooks =====
const GCal_WATCH = ['title', 'start_time', 'end_time', 'is_all_day', 'recurrence', 'category', 'status', 'deleted_at'];
const GCal_IGNORE = ['gcal_event_id', 'gcal_calendar_id', 'updated_at', 'sync_status'];

function enqueueOutbox(action: 'create' | 'push' | 'delete', itemId: string) {
  setTimeout(() => {
    db.gcalOutbox.add({ id: uuidv4(), action, itemId, createdAt: new Date().toISOString() }).catch(() => {});
  }, 0);
}

let suppressOutbox = false;

const SPECIAL_GCAL_TYPES = ['birthday', 'workingLocation', 'outOfOffice', 'focusTime'];

db.items.hook('creating', (_pk, obj) => {
  if (suppressOutbox) return;
  if (obj.type !== 'event' && obj.type !== 'task') return;
  if (!obj.start_time) return;
  if (obj.gcal_event_id) return;
  if (obj.metadata?._conflict) return;
  if (obj.metadata?.eventType && SPECIAL_GCAL_TYPES.includes(obj.metadata.eventType)) return;
  enqueueOutbox('create', obj.id);
});

db.items.hook('updating', (mods, _primKey, obj) => {
  if (suppressOutbox) return;
  if (obj.type !== 'event' && obj.type !== 'task') return;

  const keys = typeof mods === 'object' && mods ? Object.keys(mods) : [];
  if (keys.length > 0 && keys.every((k) => GCal_IGNORE.includes(k))) return;

  const hasWatch = keys.some((k) => GCal_WATCH.includes(k));
  const metaChanged = keys.includes('metadata') && mods && (mods as any).metadata && (
    (mods as any).metadata.Notes !== obj.metadata?.Notes ||
    (mods as any).metadata.due_time !== obj.metadata?.due_time ||
    (mods as any).metadata.todo_time !== obj.metadata?.todo_time
  );
  if (!hasWatch && !metaChanged) return;

  if (keys.includes('deleted_at') && (mods as any).deleted_at) {
    if (obj.gcal_event_id) enqueueOutbox('delete', obj.id);
    return;
  }
  if (obj.metadata?.eventType && SPECIAL_GCAL_TYPES.includes(obj.metadata.eventType)) return;
  enqueueOutbox(obj.gcal_event_id ? 'push' : 'create', obj.id);
});

export async function withOutboxSuppressed<T>(fn: () => Promise<T>): Promise<T> {
  suppressOutbox = true;
  try {
    return await fn();
  } finally {
    suppressOutbox = false;
  }
}

export async function ensureDefaultCategories() {
  await db.transaction('rw', db.categories, async () => {
    const all = await db.categories.toArray();
    const seen = new Map<string, string>();

    for (const c of all) {
      const key = c.name.toUpperCase();
      if (seen.has(key)) {
        await db.categories.delete(c.id);
      } else {
        seen.set(key, c.id);
      }
    }

    const count = await db.categories.count();
    if (count === 0) {
      await db.categories.bulkAdd(DEFAULT_CATEGORIES);
      return;
    }
    for (const cat of DEFAULT_CATEGORIES) {
      const exists = await db.categories.where('name').equals(cat.name).first();
      if (!exists) await db.categories.add(cat);
    }
  });
}

export async function ensureDefaultTaskLabels() {
  const count = await db.taskLabels.count();
  if (count > 0) return;
  await db.taskLabels.bulkAdd([
    { id: 'tl-general', name: 'General', color: '#71717A', created_at: OLD, updated_at: OLD },
    { id: 'tl-personal', name: 'Personal', color: '#3B82F6', created_at: OLD, updated_at: OLD },
    { id: 'tl-study', name: 'Study', color: '#10B981', created_at: OLD, updated_at: OLD },
    { id: 'tl-urgent', name: 'Urgent', color: '#F43F5E', created_at: OLD, updated_at: OLD },
  ]);
}