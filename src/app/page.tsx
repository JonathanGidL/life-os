'use client';

import { useState, useEffect, useMemo } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { syncFromCloud } from '@/lib/sync';
import {
  Search, Plus, Clock, Calendar as CalendarIcon, MoreHorizontal,
  RefreshCw, ListTodo, CheckSquare, Square, ChevronLeft, ChevronRight,
  LayoutDashboard, Pencil,
} from 'lucide-react';
import AddEventModal from '@/components/AddEventModal';
import AddCategoryModal from '@/components/AddCategoryModal';
import CategoryTableView from '@/components/CategoryTableView';
import AppLayout from '@/components/layout/AppLayout';
import EditCategoryModal from '@/components/EditCategoryModal';
import { db, ensureDefaultCategories, ensureDefaultTaskLabels, type Category, type Item } from '@/lib/db';

function hexToRgbDot(hex: string) {
  const m = hex.replace('#', '').match(/^([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i);
  if (!m) return null;
  return { r: parseInt(m[1], 16), g: parseInt(m[2], 16), b: parseInt(m[3], 16) };
}

const isSameDay = (a: Date, b: Date) =>
  a.getFullYear() === b.getFullYear() &&
  a.getMonth() === b.getMonth() &&
  a.getDate() === b.getDate();

export default function Dashboard() {
  const [activeCategory, setActiveCategory] = useState('All');
  const [isSyncing, setIsSyncing] = useState(false);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<Item | null>(null);
  const [modalMode, setModalMode] = useState<'event' | 'task'>('event');
  const [isCategoryModalOpen, setIsCategoryModalOpen] = useState(false);
  const [editingCategory, setEditingCategory] = useState<Category | null>(null);
  const [mounted, setMounted] = useState(false);
  const [currentDate, setCurrentDate] = useState<Date | null>(null);
  const [selectedMiniDate, setSelectedMiniDate] = useState<Date | null>(null);
  const [miniMonth, setMiniMonth] = useState<Date | null>(null);

  const items = useLiveQuery(() => db.items.toArray()) || [];
  const dbCategories = useLiveQuery(() => db.categories.toArray()) || [];
  const dbTaskLabels = useLiveQuery(() => db.taskLabels.toArray()) || [];
  const dbStatusFields = useLiveQuery(() => db.fields.filter((f) => f.name === '__status_options').toArray()) || [];
  const statusColorLookup = useMemo(() => {
    const map: Record<string, Record<string, string>> = {};
    for (const f of dbStatusFields) {
      map[(f.categoryName || '').toUpperCase()] = f.optionColors || {};
    }
    return map;
  }, [dbStatusFields]);

  const getStatusPillStyle = (status: string, category?: string): React.CSSProperties => {
    const c = statusColorLookup[(category || '').toUpperCase()]?.[status] || statusColorLookup['GCAL']?.[status];
    if (!c) return { backgroundColor: 'rgba(59,130,246,0.15)', color: '#60a5fa', borderColor: 'rgba(59,130,246,0.3)' };
    const m = c.replace('#', '').match(/^([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i);
    if (!m) return {};
    const r = parseInt(m[1], 16), g = parseInt(m[2], 16), b = parseInt(m[3], 16);
    return {
      backgroundColor: `rgba(${r},${g},${b},0.18)`,
      borderColor: `rgba(${r},${g},${b},0.4)`,
      color: c,
    };
  };

  const dbLabels = useLiveQuery(() => db.noteLabels.toArray()) || [];
  const taskLabelColorMap = useMemo(() => {
    const m: Record<string, string> = {};
    for (const l of dbTaskLabels) m[l.name] = l.color;
    return m;
  }, [dbTaskLabels]);

  const categoryColorMap = useMemo(() => {
    const map: Record<string, string> = { GCAL: '#A78BFA' };
    for (const c of dbCategories) map[c.name.toUpperCase()] = c.color;
    return map;
  }, [dbCategories]);

  const getCategoryDotStyle = (cat: string): React.CSSProperties => {
    const key = (cat || '').toUpperCase();
    return { backgroundColor: categoryColorMap[key] || '#71717A' };
  };

  const categories = [
    { label: 'All', value: 'All' },
    ...dbCategories.map((c) => ({ label: c.name, value: c.name })),
  ];

  useEffect(() => {
    setMounted(true);
    setCurrentDate(new Date());
    setSelectedMiniDate(new Date());
    setMiniMonth(new Date());

    const initSync = async () => {
      await ensureDefaultCategories();
      await ensureDefaultTaskLabels();
      setIsSyncing(true);
      await syncFromCloud();
      setIsSyncing(false);
    };
    initSync();
  }, []);

  // Event mendatang (hanya event, bukan task/note, exclude deleted)
  const events = useMemo(() => {
    if (!currentDate) return [];
    const now = new Date(currentDate);
    now.setHours(0, 0, 0, 0);

    return items
      .filter((i) => {
        if (i.deleted_at) return false;
        if (!i.start_time || isNaN(new Date(i.start_time).getTime())) return false;
        if (i.type === 'task' || i.type === 'note') return false;

        const eventDate = new Date(i.start_time);
        const isUpcoming = eventDate >= now;
        const s = i.status?.toLowerCase() || '';
        const isNotDone = !s.includes('done') && !s.includes('selesai') && !s.includes('cancel');
        return isUpcoming && isNotDone;
      })
      .sort((a, b) => new Date(a.start_time!).getTime() - new Date(b.start_time!).getTime())
      .slice(0, 4);
  }, [items, currentDate]);

  const { projects, standaloneTasks, childrenByParent } = useMemo(() => {
    const byParent = new Map<string, Item[]>();
    for (const i of items) {
      if (i.parent_id && !i.deleted_at) {
        const arr = byParent.get(i.parent_id) || [];
        arr.push(i);
        byParent.set(i.parent_id, arr);
      }
    }
    const projs = items
      .filter((i) => i.is_project && !i.deleted_at)
      .sort((a, b) => new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime());
    const standalone = items
      .filter((i) => i.type === 'task' && !i.is_project && !i.parent_id && !i.deleted_at)
      .filter((i) => i.title && i.title.trim() !== '')
      .sort((a, b) => new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime())
      .slice(0, 8);
    return { projects: projs, standaloneTasks: standalone, childrenByParent: byParent };
  }, [items]);

  // Data untuk Mini Calendar (pakai miniMonth, bukan currentDate)
  const miniCalendar = useMemo(() => {
    if (!miniMonth) return null;
    const year = miniMonth.getFullYear();
    const month = miniMonth.getMonth();
    const firstDay = new Date(year, month, 1).getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const cells: (Date | null)[] = [];

    for (let i = 0; i < firstDay; i++) cells.push(null);
    for (let d = 1; d <= daysInMonth; d++) cells.push(new Date(year, month, d));

    return {
      monthLabel: miniMonth.toLocaleDateString('en-US', { month: 'long', year: 'numeric' }),
      cells,
    };
  }, [miniMonth]);

  const eventsOnSelectedDate = useMemo(() => {
    if (!selectedMiniDate) return [];
    return items.filter(
      (i) =>
        !i.deleted_at &&
        i.start_time &&
        i.type !== 'task' &&
        i.type !== 'note' &&
        isSameDay(new Date(i.start_time), selectedMiniDate)
    );
  }, [items, selectedMiniDate]);

  const upcomingReminders = useMemo(() => {
    if (!mounted || !currentDate) return [];
    const today = new Date(currentDate); today.setHours(0, 0, 0, 0);
    const in3 = new Date(today); in3.setDate(in3.getDate() + 3); in3.setHours(0, 0, 0, 0);
    const getTargetDate = (i: Item): Date | null => {
      if (i.metadata?.reminder) { const d = new Date(i.metadata.reminder); if (!isNaN(d.getTime())) return d; }
      if (i.start_time) { const d = new Date(i.start_time); if (!isNaN(d.getTime())) return d; }
      return null;
    };
    return items.filter((i) => { if (i.deleted_at) return false; const d = getTargetDate(i); return !!d && d >= today && d < in3; })
      .sort((a, b) => (getTargetDate(a)?.getTime() || 0) - (getTargetDate(b)?.getTime() || 0));
  }, [items, mounted, currentDate]);

  const openSearch = () => window.dispatchEvent(new CustomEvent('orbit:open-search'));

  const handleEditCategory = async (newName: string, newColor: string) => {
    if (!editingCategory) return;
    const oldName = editingCategory.name;
    const newNameUpper = newName.toUpperCase();
    const ts = new Date().toISOString();

    if (newNameUpper !== oldName) {
      await db.items.where('category').equals(oldName).modify({ category: newNameUpper, updated_at: ts, sync_status: 'pending' } as any);
      await db.fields.where('categoryName').equals(oldName).modify({ categoryName: newNameUpper, updated_at: ts } as any);
      await db.categories.update(editingCategory.id, { name: newNameUpper, color: newColor, updated_at: ts } as any);
      if (activeCategory === oldName) setActiveCategory(newNameUpper);
    } else {
      await db.categories.update(editingCategory.id, { color: newColor, updated_at: ts } as any);
    }
    syncFromCloud();
  };

  const toggleTaskDone = async (task: Item) => {
    const isDone = task.status?.toLowerCase().includes('done') || task.status?.toLowerCase().includes('selesai');
    await db.items.update(task.id, {
      status: isDone ? 'Not Started' : 'Done',
      updated_at: new Date().toISOString(),
      sync_status: 'pending',
    });
    syncFromCloud();
  };

  return (
    <AppLayout>
      <header className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4 mb-10">
        <div className="flex items-center gap-1 bg-[#121215] border border-[#27272A] p-1 rounded-xl overflow-x-auto custom-scrollbar w-full md:w-auto max-w-full">
          <button
            onClick={() => setActiveCategory('All')}
            className={`whitespace-nowrap px-3 py-1 rounded-lg text-[11px] font-medium transition-all flex items-center gap-1.5 shrink-0 ${
              activeCategory === 'All'
                ? 'bg-blue-500/20 text-blue-300 border border-blue-500/30'
                : 'text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <LayoutDashboard className="w-3.5 h-3.5" /> All
          </button>

          {dbCategories.map((c) => (
            <div key={c.id} className="relative group shrink-0">
              <button
                onClick={() => setActiveCategory(c.name)}
                className={`whitespace-nowrap pl-3 pr-6 py-1 rounded-lg text-[11px] font-medium transition-all flex items-center gap-1.5 ${
                  activeCategory === c.name
                    ? 'bg-blue-500/20 text-blue-300 border border-blue-500/30'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                <span className="w-1.5 h-1.5 rounded-full" style={{ backgroundColor: c.color }} />
                {c.name}
              </button>
              <button
                onClick={() => setEditingCategory(c)}
                className="absolute right-1 top-1/2 -translate-y-1/2 opacity-0 group-hover:opacity-100 p-0.5 rounded text-zinc-400 hover:text-white transition-opacity"
                title="Edit kategori"
              >
                <Pencil className="w-2.5 h-2.5" />
              </button>
            </div>
          ))}

          <button
            onClick={() => setIsCategoryModalOpen(true)}
            className="p-1 ml-0.5 rounded-lg text-zinc-400 hover:text-white hover:bg-[#18181C] transition-colors shrink-0"
            title="Tambah Kategori"
          >
            <Plus className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Search button → opens palette */}
        <button
          onClick={openSearch}
          className="relative w-full md:w-72 text-left bg-[#121215] border border-[#27272A] rounded-xl pl-9 pr-12 py-2.5 text-sm text-zinc-500 hover:text-zinc-300 hover:border-blue-500/40 transition-colors"
        >
          <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-zinc-500" />
          Search anything...
          <div className="absolute right-2 top-1/2 -translate-y-1/2 flex items-center gap-1 bg-[#18181C] border border-[#27272A] px-1.5 py-0.5 rounded text-[10px] text-zinc-400 font-mono">
            /
          </div>
        </button>
      </header>

      <div className="flex flex-col md:flex-row items-start md:items-end justify-between mb-8 gap-4">
        <div>
          <h1 className="text-3xl md:text-4xl font-bold text-white mb-2 tracking-tight">
            {activeCategory === 'All'
              ? 'A little structure. A lot of possibility.'
              : `${activeCategory} Database`}
          </h1>
          <p className="text-zinc-400 text-sm flex items-center gap-2">
            {activeCategory === 'All'
              ? "Your week, in focus. Let's make room for what matters."
              : 'Kelola semua datamu persis seperti di Notion.'}
            {isSyncing && <RefreshCw className="w-3 h-3 animate-spin text-blue-400" />}
          </p>
        </div>
        <div className="flex items-center gap-1.5 text-zinc-400 font-mono text-[10px] bg-[#121215] border border-[#27272A] px-2 py-1 rounded-lg">
          <CalendarIcon className="w-3 h-3" />
          <span suppressHydrationWarning>
            {mounted && currentDate
              ? currentDate
                  .toLocaleDateString('en-US', {
                    weekday: 'short',
                    month: 'short',
                    day: 'numeric',
                    year: 'numeric',
                  })
                  .toUpperCase()
              : 'LOADING...'}
          </span>
        </div>
      </div>

      {activeCategory === 'All' && upcomingReminders.length > 0 && (
        <div className="bg-[#121215] border border-amber-500/30 rounded-2xl p-5 md:p-6 shadow-lg mb-6">
          <div className="flex items-center gap-2 mb-3">
            <span className="text-amber-400">🔔</span>
            <h2 className="text-base md:text-lg font-bold text-white">Reminders (3 hari ke depan)</h2>
            <span className="bg-amber-500/15 border border-amber-500/30 text-amber-300 text-[10px] px-2 py-0.5 rounded font-mono">{upcomingReminders.length}</span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
            {upcomingReminders.map((r) => {
              const target = new Date(r.metadata?.reminder || r.start_time);
              const isTask = r.type === 'task';
              const isNote = r.type === 'note';
              const kindLabel = isTask ? 'TASK' : isNote ? 'NOTE' : 'EVENT';
              const hasReminder = !!r.metadata?.reminder;
              return (
                <div key={r.id}
                  onClick={() => {
                    if (isTask) { setEditingItem(r); setModalMode('task'); setIsModalOpen(true); }
                    else if (!isNote) { setEditingItem(r); setModalMode('event'); setIsModalOpen(true); }
                    else window.location.href = '/notes';
                  }}
                  className="cursor-pointer flex items-center gap-3 p-3 rounded-xl bg-[#18181C] border border-[#27272A] hover:border-amber-500/40 transition-colors">
                  <div className="text-[9px] font-mono font-bold px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-300 border border-amber-500/30 shrink-0">
                    {hasReminder ? '🔔 ' : ''}{kindLabel}
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium text-zinc-200 truncate">{r.title || 'Untitled'}</p>
                    <p className="text-[10px] text-zinc-500 font-mono">
                      {target.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })} • {target.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' })}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {activeCategory === 'All' ? (
        <>
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 mb-6">
            {/* MINI CALENDAR */}
            <div className="lg:col-span-4 bg-[#121215] border border-[#27272A] rounded-2xl p-6 shadow-lg flex flex-col">
              <div className="flex items-center justify-between mb-4">
                <h2 className="text-base font-bold text-white">
                  {miniCalendar?.monthLabel || 'Calendar'}
                </h2>
                <div className="flex items-center gap-1">
                  <button
                    onClick={() => {
                      if (!miniMonth) return;
                      const d = new Date(miniMonth);
                      d.setMonth(d.getMonth() - 1);
                      setMiniMonth(d);
                    }}
                    className="p-1.5 rounded-md bg-[#18181C] border border-[#27272A] text-zinc-300 hover:text-white"
                  >
                    <ChevronLeft className="w-3.5 h-3.5" />
                  </button>
                  <button
                    onClick={() => {
                      setMiniMonth(new Date());
                      setSelectedMiniDate(new Date());
                    }}
                    className="px-2.5 py-1 rounded-md text-[10px] font-mono bg-[#18181C] border border-[#27272A] text-zinc-300 hover:text-white"
                  >
                    Today
                  </button>
                  <button
                    onClick={() => {
                      if (!miniMonth) return;
                      const d = new Date(miniMonth);
                      d.setMonth(d.getMonth() + 1);
                      setMiniMonth(d);
                    }}
                    className="p-1.5 rounded-md bg-[#18181C] border border-[#27272A] text-zinc-300 hover:text-white"
                  >
                    <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-7 gap-1 text-center text-[10px] font-mono text-zinc-500 mb-2">
                {['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'].map((d) => (
                  <div key={d}>{d}</div>
                ))}
              </div>

              <div className="grid grid-cols-7 gap-y-2 text-center">
                {miniCalendar?.cells.map((cell, idx) => {
                  if (!cell) return <div key={idx} />;

                  const isSelected = selectedMiniDate && isSameDay(cell, selectedMiniDate);
                  const isToday = currentDate && isSameDay(cell, currentDate);
                  const dayEvents = items.filter(
                    (i) =>
                      !i.deleted_at &&
                      i.start_time &&
                      i.type !== 'task' &&
                      i.type !== 'note' &&
                      isSameDay(new Date(i.start_time), cell)
                  );

                  return (
                    <button
                      key={idx}
                      onClick={() => setSelectedMiniDate(cell)}
                      className="flex flex-col items-center justify-center h-9 relative group"
                    >
                      <span
                        className={`w-7 h-7 flex items-center justify-center rounded-full text-xs font-mono transition-colors ${
                          isSelected
                            ? 'bg-blue-500 text-white font-bold shadow-[0_0_10px_rgba(59,130,246,0.5)]'
                            : isToday
                            ? 'border border-blue-500/60 text-blue-400'
                            : 'text-zinc-300 group-hover:bg-[#18181C]'
                        }`}
                      >
                        {cell.getDate()}
                      </span>
                      <div className="flex gap-0.5 mt-0.5 h-1">
                        {dayEvents.slice(0, 3).map((ev) => (
                          <span
                            key={ev.id}
                            className="w-1 h-1 rounded-full"
                            style={getCategoryDotStyle(ev.category)}
                          />
                        ))}
                      </div>
                    </button>
                  );
                })}
              </div>

              <div className="mt-4 pt-4 border-t border-[#27272A]">
                <div className="flex items-center justify-between mb-2">
                  <p className="text-[10px] font-bold text-zinc-500 tracking-wider font-mono">
                    {selectedMiniDate
                      ? selectedMiniDate
                          .toLocaleDateString('en-US', {
                            weekday: 'long',
                            month: 'short',
                            day: 'numeric',
                          })
                          .toUpperCase()
                      : 'TODAY'}
                  </p>
                  {eventsOnSelectedDate.length > 0 && (
                    <span className="text-[10px] font-mono text-zinc-500 bg-[#18181C] border border-[#27272A] px-1.5 py-0.5 rounded">
                      {eventsOnSelectedDate.length}
                    </span>
                  )}
                </div>

                {eventsOnSelectedDate.length === 0 ? (
                  <p className="text-xs text-zinc-500">Tidak ada event pada tanggal ini.</p>
                ) : (
                  <div className="space-y-1 max-h-[160px] overflow-y-auto custom-scrollbar pr-1">
                    {[...eventsOnSelectedDate]
                      .sort(
                        (a, b) =>
                          new Date(a.start_time!).getTime() - new Date(b.start_time!).getTime()
                      )
                      .map((ev) => {
                        const d = new Date(ev.start_time!);
                        const timeStr = ev.is_all_day
                          ? 'ALL DAY'
                          : d.toLocaleTimeString('en-US', {
                              hour: '2-digit',
                              minute: '2-digit',
                              hour12: false,
                            });
                        return (
                          <div
                            key={ev.id}
                            onClick={() => { setEditingItem(ev); setModalMode('event'); setIsModalOpen(true); }}
                            className="flex items-center gap-2 px-2 py-1 rounded-md bg-[#18181C] border border-[#27272A]/60 hover:border-zinc-600 transition-colors cursor-pointer"
                            title={`${ev.title} • ${timeStr}`}
                          >
                            <span
                              className="w-1.5 h-1.5 rounded-full shrink-0"
                              style={getCategoryDotStyle(ev.category)}
                            />
                            <span className="flex-1 text-[11px] text-zinc-300 truncate">
                              {ev.title || 'Untitled'}
                            </span>
                            <span className="text-[9px] font-mono text-zinc-500 shrink-0">
                              {timeStr}
                            </span>
                          </div>
                        );
                      })}
                  </div>
                )}
              </div>
            </div>

            {/* UPCOMING SCHEDULE */}
            <div className="lg:col-span-8 bg-[#121215] border border-[#27272A] rounded-2xl p-5 md:p-6 flex flex-col shadow-lg">
              <div className="flex flex-col gap-4 mb-5 md:mb-6 md:flex-row md:items-center md:justify-between">
                <div className="flex items-center gap-2 md:gap-3 min-w-0">
                  <CalendarIcon className="w-5 h-5 text-blue-400 shrink-0" />
                  <h2 className="text-base md:text-lg font-bold text-white whitespace-nowrap">Upcoming Schedule</h2>
                  <span className="bg-[#18181C] border border-[#27272A] text-zinc-400 text-[10px] md:text-xs px-2 py-1 rounded-md font-mono whitespace-nowrap shrink-0">
                    {events.length} events
                  </span>
                </div>
                <button
                  onClick={() => { setModalMode('event'); setIsModalOpen(true); }}
                  className="bg-blue-600 hover:bg-blue-500 text-white text-sm font-medium px-4 py-2.5 rounded-xl flex items-center justify-center gap-2 transition-all shadow-[0_0_15px_rgba(59,130,246,0.3)] w-full md:w-auto shrink-0"
                >
                  <Plus className="w-4 h-4" /> Add Event
                </button>
              </div>

              <div className="space-y-3.5 flex-1 overflow-y-auto pr-2 custom-scrollbar">
                {events.length === 0 ? (
                  <div className="flex flex-col items-center justify-center py-12 text-zinc-500">
                    <CalendarIcon className="w-10 h-10 mb-2 opacity-20" />
                    <p className="text-sm">Belum ada event mendatang.</p>
                  </div>
                ) : (
                  events.map((ev) => {
                    const d = new Date(ev.start_time!);
                    const timeStr = ev.is_all_day
                      ? 'ALL DAY'
                      : d.toLocaleTimeString('en-US', {
                          hour: '2-digit',
                          minute: '2-digit',
                          hour12: false,
                        });
                    return (
                      <div
                        key={ev.id}
                        onClick={() => { setEditingItem(ev); setModalMode('event'); setIsModalOpen(true); }}
                        className="bg-[#18181C] border border-[#27272A] rounded-xl p-3 md:p-3.5 flex items-center gap-2.5 md:gap-4 hover:border-zinc-600 transition-all cursor-pointer group"
                      >
                        <div className="flex flex-col items-center justify-center w-10 h-12 md:w-12 md:h-14 bg-[#121215] rounded-lg border border-[#27272A] group-hover:border-blue-500/50 transition-colors shrink-0">
                          <span className="text-[8px] md:text-[9px] text-zinc-500 font-bold uppercase leading-none">
                            {d.toLocaleDateString('en-US', { month: 'short' })}
                          </span>
                          <span className="text-sm md:text-base font-bold text-white font-mono leading-none mt-0.5">
                            {d.getDate()}
                          </span>
                          <span className="text-[7px] md:text-[8px] text-zinc-500 font-bold uppercase leading-none mt-0.5">
                            {d.toLocaleDateString('en-US', { weekday: 'short' })}
                          </span>
                        </div>
                        <div className="flex-1 min-w-0">
                          <h3 className="text-xs md:text-sm font-semibold text-zinc-200 truncate group-hover:text-white transition-colors">
                            {ev.title || 'Untitled Event'}
                          </h3>
                          <div className="flex items-center gap-1 md:gap-1.5 mt-1 text-[10px] md:text-xs text-zinc-400 font-mono min-w-0">
                            <Clock className="w-3 h-3 shrink-0" />
                            <span className="whitespace-nowrap shrink-0">{timeStr}</span>
                            <span className="text-zinc-600 shrink-0">•</span>
                            <span className="truncate">{ev.category || 'GENERAL'}</span>
                          </div>
                        </div>
                        <div
                          className="px-1.5 py-0.5 md:px-3 md:py-1 rounded-full text-[9px] md:text-[10px] font-medium whitespace-nowrap shrink-0 border"
                          style={getStatusPillStyle(ev.status || 'Upcoming', ev.category)}
                        >
                          {ev.status || 'Upcoming'}
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          </div>

          {/* DEDICATED TODO LIST AREA */}
          <div className="bg-[#121215] border border-[#27272A] rounded-2xl p-5 md:p-6 shadow-lg">
            <div className="flex flex-col gap-4 mb-5 md:mb-6 md:flex-row md:items-center md:justify-between">
              <div className="flex items-center gap-2 md:gap-3 min-w-0 flex-wrap">
                <ListTodo className="w-5 h-5 text-amber-400 shrink-0" />
                <h2 className="text-base md:text-lg font-bold text-white whitespace-nowrap">Task &amp; Todo List</h2>
                <div className="flex items-center gap-2 text-[10px] md:text-xs text-zinc-400 font-mono whitespace-nowrap shrink-0">
                  <span>{standaloneTasks.length + projects.length} tasks pending</span>
                </div>
              </div>
              <button
                onClick={() => { setModalMode('task'); setIsModalOpen(true); }}
                className="bg-transparent border border-[#27272A] hover:bg-[#18181C] text-zinc-300 text-sm font-medium px-4 py-2.5 rounded-xl flex items-center justify-center gap-2 transition-all w-full md:w-auto shrink-0"
              >
                <Plus className="w-4 h-4" /> Add Task
              </button>
            </div>

            {projects.length === 0 && standaloneTasks.length === 0 ? (
              <div className="py-8 text-center text-zinc-500 text-sm">
                Belum ada todo/task. Tambahkan lewat tombol Add Task.
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {projects.map((project) => {
                  const kids = childrenByParent.get(project.id) || [];
                  return (
                    <div key={project.id} className="md:col-span-2 p-3 rounded-xl bg-[#121215] border border-blue-500/30">
                      <div className="flex items-center gap-2 mb-2">
                        <span className="text-[9px] font-mono font-bold px-1.5 py-0.5 rounded bg-blue-500/20 text-blue-300 border border-blue-500/30">PROJECT</span>
                        <p
                          className="text-sm font-semibold text-white truncate cursor-pointer hover:text-blue-300 transition-colors"
                          onClick={() => { setEditingItem(project); setModalMode('task'); setIsModalOpen(true); }}
                        >{project.title}</p>
                        <span className="ml-auto text-[10px] font-mono text-zinc-500">{kids.length}</span>
                      </div>
                      {kids.length === 0 ? (
                        <p className="text-[11px] text-zinc-500 pl-2">Belum ada item.</p>
                      ) : (
                        <div className="space-y-1 pl-2 border-l border-[#27272A]">
                          {kids.map((k) => {
                            const kd = k.status?.toLowerCase().includes('done') || k.status?.toLowerCase().includes('selesai');
                            return (
                              <div key={k.id} onClick={() => { setEditingItem(k); setModalMode('task'); setIsModalOpen(true); }} className="flex items-center gap-2 py-0.5 cursor-pointer hover:text-white">
                                <button className="shrink-0" onClick={(e) => { e.stopPropagation(); toggleTaskDone(k); }}>
                                  {kd ? <CheckSquare className="w-3.5 h-3.5 text-emerald-400" /> : <Square className="w-3.5 h-3.5 text-zinc-500" />}
                                </button>
                                <span className={`text-xs ${kd ? 'line-through text-zinc-500' : 'text-zinc-300'}`}>{k.title}</span>
                                {k.metadata?.due_time && <span className="text-[9px] font-mono text-rose-300">due {k.metadata.due_time}</span>}
                                {k.metadata?.todo_time && <span className="text-[9px] font-mono text-blue-300">@ {k.metadata.todo_time}</span>}
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                })}

                {standaloneTasks.map((task) => {
                  const done = task.status?.toLowerCase().includes('done') || task.status?.toLowerCase().includes('selesai');
                  const subtasks = childrenByParent.get(task.id) || [];
                  const dueTimeM = task.metadata?.due_time;
                  const todoTimeM = task.metadata?.todo_time;
                  return (
                    <div
                      key={task.id}
                      onClick={() => { setEditingItem(task); setModalMode('task'); setIsModalOpen(true); }}
                      className="cursor-pointer p-3 rounded-xl bg-[#18181C] border border-dashed border-[#3A4150] hover:border-zinc-500 transition-colors flex flex-col gap-2"
                    >
                      <div className="flex items-start gap-3">
                        <button
                          className="mt-0.5 shrink-0"
                          onClick={(e) => { e.stopPropagation(); toggleTaskDone(task); }}
                        >
                          {done ? <CheckSquare className="w-4 h-4 text-emerald-400" /> : <Square className="w-4 h-4 text-zinc-500" />}
                        </button>
                        <div className="flex-1 min-w-0">
                          <p className={`text-sm font-medium ${done ? 'line-through text-zinc-500' : 'text-zinc-200'}`}>{task.title}</p>
                          {Array.isArray(task.metadata?.tags) && task.metadata.tags.length > 0 && (
                            <div className="flex flex-wrap gap-1 mt-1">
                              {task.metadata.tags.map((t: string) => {
                                const lbl = dbLabels.find((l) => l.name === t);
                                return (
                                  <span key={t} className="text-[9px] px-1.5 py-0.5 rounded border font-semibold"
                                    style={{
                                      color: lbl?.color || '#a1a1aa',
                                      borderColor: (lbl?.color || '#3f3f46') + '80',
                                      backgroundColor: (lbl?.color || '#3f3f46') + '20',
                                    }}>
                                    {t}
                                  </span>
                                );
                              })}
                            </div>
                          )}
                          <div className="flex items-center gap-2 mt-2 flex-wrap">
                            <span className="flex items-center gap-1.5 text-[10px] text-zinc-400 bg-[#121215] border border-[#27272A] px-2 py-0.5 rounded-md">
                              <span className="w-1.5 h-1.5 rounded-full" style={{ backgroundColor: taskLabelColorMap[task.category] || '#71717a' }} />
                              {task.category || 'GENERAL'}
                            </span>
                            {task.start_time && (
                              <span className="text-[10px] text-zinc-400 font-mono bg-[#121215] border border-[#27272A] px-2 py-0.5 rounded-md">
                                {new Date(task.start_time).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }).toUpperCase()}
                              </span>
                            )}
                            {dueTimeM && (
                              <span className="text-[10px] text-rose-300 font-mono bg-rose-500/10 border border-rose-500/30 px-1.5 py-0.5 rounded-md">
                                due {dueTimeM}
                              </span>
                            )}
                            {todoTimeM && (
                              <span className="text-[10px] text-blue-300 font-mono bg-blue-500/10 border border-blue-500/30 px-1.5 py-0.5 rounded-md">
                                @ {todoTimeM}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                      {subtasks.length > 0 && (
                        <div className="ml-7 pl-3 border-l border-[#27272A] space-y-1">
                          {subtasks.map((sub) => {
                            const sd = sub.status?.toLowerCase().includes('done') || sub.status?.toLowerCase().includes('selesai');
                            return (
                              <div key={sub.id} className="flex items-center gap-2 text-[11px]">
                                <button className="shrink-0" onClick={(e) => { e.stopPropagation(); toggleTaskDone(sub); }}>
                                  {sd ? <CheckSquare className="w-3 h-3 text-emerald-400" /> : <Square className="w-3 h-3 text-zinc-500" />}
                                </button>
                                <span className={sd ? 'line-through text-zinc-500' : 'text-zinc-400'}>{sub.title}</span>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </>
      ) : (
        <CategoryTableView key={activeCategory} category={activeCategory} />
      )}

      <AddEventModal
        isOpen={isModalOpen}
        onClose={() => { setIsModalOpen(false); setEditingItem(null); }}
        mode={modalMode}
        editItem={editingItem}
      />
      <AddCategoryModal isOpen={isCategoryModalOpen} onClose={() => setIsCategoryModalOpen(false)} />
      <EditCategoryModal
        open={!!editingCategory}
        onClose={() => setEditingCategory(null)}
        category={editingCategory}
        onSave={handleEditCategory}
      />
    </AppLayout>
  );
}