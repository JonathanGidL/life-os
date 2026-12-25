'use client';

import { useState, useEffect, useMemo, useRef } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, type Item, type NoteLabel } from '@/lib/db';
import { syncFromCloud } from '@/lib/sync';
import { expandAllRecurrences } from '@/lib/recurrence';
import {
  ChevronLeft, ChevronRight, Plus, Clock, X, MapPin, CheckCircle2,
  ListTodo, CheckSquare, Square,
} from 'lucide-react';
import AddEventModal from '@/components/AddEventModal';
import AppLayout from '@/components/layout/AppLayout';

const HOURS = 24;
const PIXELS_PER_HOUR = 64;

function hexToRgbColor(hex: string) {
  const m = hex.replace('#', '').match(/^([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i);
  if (!m) return null;
  return { r: parseInt(m[1], 16), g: parseInt(m[2], 16), b: parseInt(m[3], 16) };
}

function buildBlockStyle(color: string | undefined): React.CSSProperties {
  const c = color || '#71717A';
  const rgb = hexToRgbColor(c);
  const pageBg = 18; // #121215 → R/G/B = 18
  const mix = (ch: number, bg: number) => Math.round(0.2 * ch + 0.8 * bg);

  if (!rgb) {
    return {
      backgroundColor: `rgb(${mix(113, pageBg)}, ${mix(113, pageBg)}, ${mix(122, pageBg)})`,
      borderColor: 'rgba(113,113,122,0.5)',
      color: '#f4f4f5',
    };
  }

  return {
    // 20% warna + 80% background halaman → opaque, tidak ada teks belakang tembus
    backgroundColor: `rgb(${mix(rgb.r, pageBg)}, ${mix(rgb.g, pageBg)}, ${mix(rgb.b, pageBg)})`,
    borderColor: `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, 0.5)`,
    color: '#f4f4f5',
  };
}

function formatEventTimeRange(ev: Item): string {
  if (!ev.start_time) return '';
  const start = new Date(ev.start_time);
  const startStr = start.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: false });
  if (ev.end_time) {
    const end = new Date(ev.end_time);
    const endStr = end.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: false });
    if (startStr !== endStr) return `${startStr} – ${endStr}`;
  }
  return startStr;
}

function getTodoStyle(todo: Item, taskLabelColorMap: Record<string, string>): React.CSSProperties {
  const c = taskLabelColorMap[todo.category || ''] || '#71717a';
  const m = c.replace('#', '').match(/^([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i);
  if (!m) return { backgroundColor: 'rgba(113,113,122,0.2)', borderColor: 'rgba(113,113,122,0.5)', color: '#f4f4f5', borderStyle: 'dashed' };
  const r = parseInt(m[1], 16), g = parseInt(m[2], 16), b = parseInt(m[3], 16);
  return {
    backgroundColor: `rgba(${r},${g},${b},0.22)`,
    borderColor: `rgba(${r},${g},${b},0.55)`,
    color: '#f4f4f5',
    borderStyle: 'dashed',
  };
}

const startOfDay = (d: Date) => {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  return x;
};

const isSameDay = (a: Date, b: Date) =>
  a.getFullYear() === b.getFullYear() &&
  a.getMonth() === b.getMonth() &&
  a.getDate() === b.getDate();

export default function CalendarPage() {
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [selectedEvent, setSelectedEvent] = useState<Item | null>(null);
  const [isDetailOpen, setIsDetailOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<Item | null>(null);
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [hoveredEventId, setHoveredEventId] = useState<string | null>(null);

  const [mounted, setMounted] = useState(false);
  const [baseDate, setBaseDate] = useState<Date | null>(null);
  const [view, setView] = useState<'day' | '3-day' | 'week'>('week');
  const [showTodos, setShowTodos] = useState(true);
  const [now, setNow] = useState<Date | null>(null);
  const [inspectorOpen, setInspectorOpen] = useState(true);

  const scrollRef = useRef<HTMLDivElement | null>(null);
  const scrolledOnce = useRef(false);

  // Filter deleted
  const items = useLiveQuery(() => db.items.filter((i) => !i.deleted_at).toArray()) || [];
  const dbCategories = useLiveQuery(() => db.categories.toArray()) || [];
  const dbLabels = useLiveQuery(() => db.noteLabels.toArray()) || [];
  const labelColorMap = useMemo(() => {
    const m: Record<string, string> = {};
    for (const l of dbLabels) m[l.name] = l.color;
    return m;
  }, [dbLabels]);
  const dbTaskLabels = useLiveQuery(() => db.taskLabels.toArray()) || [];
  const taskLabelColorMap = useMemo(() => {
    const m: Record<string, string> = {};
    for (const l of dbTaskLabels) m[l.name] = l.color;
    return m;
  }, [dbTaskLabels]);
  const [hiddenCats, setHiddenCats] = useState<Set<string>>(new Set());
  const [canHover, setCanHover] = useState(false);
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const mq = window.matchMedia('(hover: hover)');
    const update = () => setCanHover(mq.matches);
    update();
    mq.addEventListener('change', update);
    return () => mq.removeEventListener('change', update);
  }, []);

  const categoryColorMap = useMemo(() => {
    const map: Record<string, string> = { GCAL: '#A78BFA' };
    for (const c of dbCategories) map[c.name.toUpperCase()] = c.color;
    return map;
  }, [dbCategories]);

  const getBlockStyle = (cat: string): React.CSSProperties => {
    const key = (cat || '').toUpperCase();
    return buildBlockStyle(categoryColorMap[key]);
  };

  useEffect(() => {
    setMounted(true);
    setBaseDate(new Date());
    setNow(new Date());
    try {
      const raw = localStorage.getItem('orbit-cal-hidden');
      setHiddenCats(new Set(raw ? JSON.parse(raw) : []));
    } catch {}
    syncFromCloud();

    const timer = setInterval(() => setNow(new Date()), 60 * 1000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    try { localStorage.setItem('orbit-cal-hidden', JSON.stringify(Array.from(hiddenCats))); } catch {}
  }, [hiddenCats]);

  const toggleCat = (key: string) => setHiddenCats((prev) => {
    const n = new Set(prev);
    if (n.has(key)) n.delete(key); else n.add(key);
    return n;
  });

  const catChips = useMemo(() => {
    const ev = dbCategories.map((c) => ({ key: `event:${c.name}`, label: c.name, color: c.color, kind: 'event' as const }));
    const tk = dbTaskLabels.map((l) => ({ key: `task:${l.name}`, label: l.name, color: l.color, kind: 'task' as const }));
    return [...ev, ...tk];
  }, [dbCategories, dbTaskLabels]);

  useEffect(() => {
    if (!mounted || !now || !scrollRef.current || scrolledOnce.current) return;
    const targetTop = Math.max(0, (now.getHours() - 1) * PIXELS_PER_HOUR);
    scrollRef.current.scrollTo({ top: targetTop, behavior: 'smooth' });
    scrolledOnce.current = true;
  }, [mounted, now]);

  const visibleDays = useMemo(() => {
    if (!baseDate) return [];
    if (view === 'day') return [startOfDay(baseDate)];
    if (view === '3-day') {
      return Array.from({ length: 3 }).map((_, i) => {
        const d = startOfDay(baseDate);
        d.setDate(d.getDate() + i);
        return d;
      });
    }
    const day = baseDate.getDay();
    const distToMonday = day === 0 ? -6 : 1 - day;
    const monday = startOfDay(baseDate);
    monday.setDate(monday.getDate() + distToMonday);
    return Array.from({ length: 7 }).map((_, i) => {
      const d = new Date(monday);
      d.setDate(monday.getDate() + i);
      return d;
    });
  }, [baseDate, view]);

  // Expand recurring items within visible range (virtual, not persisted)
  const expandedItems = useMemo(() => {
    if (visibleDays.length === 0) return items;
    const rs = new Date(visibleDays[0]);
    rs.setHours(0, 0, 0, 0);
    const re = new Date(visibleDays[visibleDays.length - 1]);
    re.setHours(23, 59, 59, 999);
    return expandAllRecurrences(items, rs, re);
  }, [items, visibleDays]);

  const allItemsInRange = useMemo(() => {
    if (visibleDays.length === 0) return [];
    return expandedItems.filter((item) => {
      if (!item.start_time) return false;
      const d = new Date(item.start_time);
      if (isNaN(d.getTime())) return false;
      const isTask = item.type === 'task';
      const key = `${isTask ? 'task' : 'event'}:${item.category || ''}`;
      if (hiddenCats.has(key)) return false;
      return visibleDays.some((vd) => isSameDay(vd, d));
    });
  }, [expandedItems, visibleDays, hiddenCats]);

  const timedEvents = useMemo(
    () => allItemsInRange.filter((i) => i.type !== 'task' && i.type !== 'note' && !i.is_all_day),
    [allItemsInRange]
  );
  const allDayEvents = useMemo(
    () => allItemsInRange.filter((i) => i.type !== 'task' && i.type !== 'note' && i.is_all_day),
    [allItemsInRange]
  );
  const todoWithDate = useMemo(
    () => allItemsInRange.filter((i) => i.type === 'task'),
    [allItemsInRange]
  );

  const undatedTodos = useMemo(
    () => items.filter((i) => i.type === 'task' && !hiddenCats.has(`task:${i.category || ''}`)),
    [items, hiddenCats]
  );

  const openDetail = (item: Item) => {
    setHoveredEventId(null);
    setSelectedEvent(item);
    setIsDetailOpen(true);
  };

  useEffect(() => {
    if (selectedEvent && !items.find((i) => i.id === selectedEvent.id)) {
      setSelectedEvent(null);
      setIsDetailOpen(false);
    }
  }, [items, selectedEvent]);

  const goPrev = () => {
    if (!baseDate) return;
    const d = new Date(baseDate);
    const step = view === 'day' ? 1 : view === '3-day' ? 3 : 7;
    d.setDate(d.getDate() - step);
    setBaseDate(d);
  };

  const goNext = () => {
    if (!baseDate) return;
    const d = new Date(baseDate);
    const step = view === 'day' ? 1 : view === '3-day' ? 3 : 7;
    d.setDate(d.getDate() + step);
    setBaseDate(d);
  };

  const goToday = () => setBaseDate(new Date());

  if (!mounted || !baseDate || !now || visibleDays.length === 0) {
    return (
      <AppLayout>
        <div className="h-[60vh] flex items-center justify-center text-zinc-500 font-mono">
          Memuat kalender...
        </div>
      </AppLayout>
    );
  }

  const todayStr = now.toDateString();
  const nowTop = (now.getHours() + now.getMinutes() / 60) * PIXELS_PER_HOUR;
  const nowLabel = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;

  const selectedDate = startOfDay(baseDate);
  const selectedDayEvents = expandedItems.filter(
    (i) => i.start_time && i.type !== 'task' && i.type !== 'note' && isSameDay(new Date(i.start_time), selectedDate)
  );
  
  const hoursPlanned = selectedDayEvents.reduce((acc, ev) => {
    if (!ev.start_time) return acc;
    const s = new Date(ev.start_time).getTime();
    const e = ev.end_time ? new Date(ev.end_time).getTime() : s + 60 * 60 * 1000;
    return acc + Math.max((e - s) / (1000 * 60 * 60), 0);
  }, 0);

  return (
    <AppLayout>
      <div className="flex gap-6 h-[calc(100vh-88px)] md:h-[calc(100vh-100px)] min-h-[480px]">

        {/* ================= INSPECTOR PANEL KIRI (COLLAPSIBLE) ================= */}
        {inspectorOpen && (
          <aside className="hidden xl:flex w-[280px] shrink-0 flex-col bg-[#121215] border border-[#27272A] rounded-2xl overflow-y-auto custom-scrollbar">
            <div className="p-5 border-b border-[#27272A]">
              <h2 className="text-sm font-semibold text-zinc-300 mb-4">Your calendar</h2>
              <div className="bg-[#18181C] border border-[#27272A] rounded-xl p-4">
                <p className="text-[10px] font-bold text-zinc-500 tracking-wider font-mono mb-1">
                  {selectedDate.toLocaleDateString('en-US', { weekday: 'long' }).toUpperCase()}
                </p>
                <div className="flex items-baseline gap-2 mb-2">
                  <span className="text-3xl font-bold text-white font-mono">{selectedDate.getDate()}</span>
                  <span className="text-sm text-zinc-400 font-medium">
                    {selectedDate.toLocaleDateString('en-US', { month: 'long', year: 'numeric' })}
                  </span>
                </div>
                <p className="text-xs text-zinc-500">
                  {selectedDayEvents.length} events <span className="mx-1">•</span>{' '}
                  {hoursPlanned.toFixed(1)} hours planned
                </p>
              </div>
            </div>

            {/* Mini Month Picker */}
            <div className="p-5 border-b border-[#27272A]">
              <div className="flex items-center justify-between mb-3">
                <span className="text-sm font-semibold text-zinc-300">
                  {baseDate.toLocaleDateString('en-US', { month: 'long', year: 'numeric' })}
                </span>
              </div>
              <div className="grid grid-cols-7 gap-1 text-center text-[10px] font-mono mb-1">
                {['S', 'M', 'T', 'W', 'T', 'F', 'S'].map((d, i) => (
                  <div key={i} className="text-zinc-600 py-1">{d}</div>
                ))}
              </div>
              <div className="grid grid-cols-7 gap-1 text-center">
                {Array.from({ length: 35 }).map((_, idx) => {
                  const firstDay = new Date(baseDate.getFullYear(), baseDate.getMonth(), 1).getDay();
                  const dayNum = idx - firstDay + 1;
                  const daysInMonth = new Date(baseDate.getFullYear(), baseDate.getMonth() + 1, 0).getDate();
                  if (dayNum < 1 || dayNum > daysInMonth) return <div key={idx} />;

                  const cellDate = new Date(baseDate.getFullYear(), baseDate.getMonth(), dayNum);
                  const isSelected = isSameDay(cellDate, baseDate);
                  const isToday = cellDate.toDateString() === todayStr;
                  const hasEvent = items.some(
                    (i) => i.start_time && isSameDay(new Date(i.start_time), cellDate)
                  );

                  return (
                    <button
                      key={idx}
                      onClick={() => setBaseDate(cellDate)}
                      className={`relative w-6 h-6 mx-auto flex items-center justify-center rounded-full text-[11px] font-mono transition-colors ${
                        isSelected
                          ? 'bg-blue-500 text-white font-bold'
                          : isToday
                          ? 'border border-blue-500/60 text-blue-400'
                          : 'text-zinc-400 hover:bg-[#18181C]'
                      }`}
                    >
                      {dayNum}
                      {hasEvent && !isSelected && (
                        <span className="absolute bottom-0 w-1 h-1 rounded-full bg-blue-400" />
                      )}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Event Details */}
            <div className="p-5 border-b border-[#27272A] flex-1">
              <h3 className="text-sm font-semibold text-white mb-3">Event Details</h3>
              {selectedEvent ? (
                <>
                  <h4 className="text-base font-bold text-white mb-1">{selectedEvent.title}</h4>
                  <p className="text-xs text-zinc-400 mb-3">
                    {selectedEvent.start_time
                      ? new Date(selectedEvent.start_time).toLocaleDateString('en-US', {
                          weekday: 'short',
                          month: 'short',
                          day: 'numeric',
                        })
                      : '-'}
                  </p>
                  <div className="flex items-center gap-2 text-xs text-zinc-300 font-mono mb-4 bg-[#18181C] border border-[#27272A] rounded-lg px-2 py-1.5">
                    <Clock className="w-3.5 h-3.5 text-blue-400" />
                    {selectedEvent.is_all_day
                      ? 'All Day'
                      : selectedEvent.start_time
                      ? new Date(selectedEvent.start_time).toLocaleTimeString('en-US', {
                          hour: '2-digit',
                          minute: '2-digit',
                          hour12: false,
                        })
                      : '-'}
                    {selectedEvent.end_time && !selectedEvent.is_all_day
                      ? ` - ${new Date(selectedEvent.end_time).toLocaleTimeString('en-US', {
                          hour: '2-digit',
                          minute: '2-digit',
                          hour12: false,
                        })}`
                      : ''}
                  </div>

                  <div className="mb-4">
                    <p className="text-[10px] font-bold text-zinc-500 tracking-wider mb-1 font-mono">CATEGORY</p>
                    <div className="flex items-center gap-2 bg-[#18181C] border border-[#27272A] px-3 py-2 rounded-lg text-xs text-zinc-200">
                      <span className="w-2 h-2 rounded-full bg-blue-400" />
                      {selectedEvent.category || 'GENERAL'}
                    </div>
                  </div>

                  {selectedEvent.metadata?.Notes && (
                    <div className="mb-4">
                      <p className="text-[10px] font-bold text-zinc-500 tracking-wider mb-1 font-mono">NOTES</p>
                      <div className="bg-[#18181C] border border-[#27272A] p-3 rounded-lg text-xs text-zinc-300 whitespace-pre-wrap">
                        {selectedEvent.metadata.Notes}
                      </div>
                    </div>
                  )}

                  {selectedEvent.metadata?.Location && (
                    <div className="flex items-center gap-2 text-xs text-zinc-400 mb-4">
                      <MapPin className="w-3.5 h-3.5 text-zinc-500" />
                      {selectedEvent.metadata.Location}
                    </div>
                  )}
                </>
              ) : (
                <p className="text-xs text-zinc-500">Klik salah satu event di kalender untuk melihat detailnya.</p>
              )}
            </div>

            {/* Todo List */}
            <div className="p-5">
              <div className="flex items-center justify-between mb-3">
                <div className="flex items-center gap-2">
                  <ListTodo className="w-4 h-4 text-amber-400" />
                  <h3 className="text-sm font-semibold text-white">Todo List</h3>
                </div>
                <span className="text-[10px] font-mono text-zinc-500">{undatedTodos.length}</span>
              </div>
              <div className="space-y-2 max-h-56 overflow-y-auto custom-scrollbar pr-1">
                {undatedTodos.length === 0 ? (
                  <p className="text-xs text-zinc-500">Belum ada todo.</p>
                ) : (
                  undatedTodos.slice(0, 8).map((todo) => {
                    const done = todo.status?.toLowerCase().includes('done') || todo.status?.toLowerCase().includes('selesai');
                    return (
                      <div
                        key={todo.id}
                        className="flex items-start gap-2 p-2 rounded-lg bg-[#18181C] border border-dashed border-[#3A4150] hover:border-zinc-500 transition-colors cursor-pointer"
                        onClick={() => openDetail(todo)}
                      >
                        {done ? (
                          <CheckSquare className="w-3.5 h-3.5 text-emerald-400 mt-0.5 shrink-0" />
                        ) : (
                          <Square className="w-3.5 h-3.5 text-zinc-500 mt-0.5 shrink-0" />
                        )}
                        <span className={`text-xs ${done ? 'line-through text-zinc-500' : 'text-zinc-300'}`}>
                          {todo.title}
                        </span>
                      </div>
                    );
                  })
                )}
              </div>
            </div>

            <div className="p-5 pt-0">
              <div className="bg-emerald-950/30 border border-emerald-500/30 rounded-xl p-3 flex items-center gap-2 text-emerald-400 text-xs font-medium">
                <CheckCircle2 className="w-4 h-4" /> Google Calendar • Synced
              </div>
            </div>
          </aside>
        )}

        {/* ================= MAIN CALENDAR AREA ================= */}
        <div className="flex-1 flex flex-col min-w-0 bg-[#121215] border border-[#27272A] rounded-2xl overflow-hidden">
          {/* Header */}
          <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4 p-4 border-b border-[#27272A] shrink-0">
            <div className="flex items-center gap-3 md:gap-4 w-full md:w-auto">
              <div className="min-w-0">
                <h2 className="text-base md:text-lg font-bold text-white whitespace-nowrap overflow-hidden text-ellipsis">
                  {view === 'week'
                    ? `${visibleDays[0].toLocaleDateString('en-US', { month: 'short', day: 'numeric' })} – ${visibleDays[6].toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}`
                    : view === '3-day'
                    ? `${visibleDays[0].toLocaleDateString('en-US', { month: 'short', day: 'numeric' })} – ${visibleDays[2].toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}`
                    : visibleDays[0].toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })}
                </h2>
                <p className="text-[10px] text-zinc-500 font-mono mt-0.5">
                  {visibleDays[0].getFullYear()} / 24H VIEW
                </p>
              </div>

              <div className="flex items-center bg-[#18181C] border border-[#27272A] rounded-lg overflow-hidden shrink-0">
                <button onClick={goPrev} className="px-1.5 md:px-2 py-1 md:py-1.5 hover:bg-[#27272A] text-zinc-400 border-r border-[#27272A]">
                  <ChevronLeft className="w-3.5 h-3.5 md:w-4 md:h-4" />
                </button>
                <button onClick={goToday} className="px-2 md:px-3 py-1 md:py-1.5 text-[11px] md:text-xs font-medium text-zinc-300 hover:bg-[#27272A]">
                  Today
                </button>
                <button onClick={goNext} className="px-1.5 md:px-2 py-1 md:py-1.5 hover:bg-[#27272A] text-zinc-400 border-l border-[#27272A]">
                  <ChevronRight className="w-3.5 h-3.5 md:w-4 md:h-4" />
                </button>
              </div>
            </div>

            <div className="flex items-center gap-2.5 flex-wrap">
              {/* Toggle inspector panel */}
              <button
                onClick={() => setInspectorOpen((o) => !o)}
                className="hidden xl:flex p-2 bg-[#18181C] border border-[#27272A] hover:border-blue-500/40 rounded-xl text-zinc-400 hover:text-white transition-colors"
                title={inspectorOpen ? 'Sembunyikan panel kiri' : 'Tampilkan panel kiri'}
              >
                {inspectorOpen ? <ChevronLeft className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
              </button>

              {/* View Switcher */}
              <div className="flex bg-[#18181C] border border-[#27272A] p-1 rounded-xl">
                {(['day', '3-day', 'week'] as const).map((v) => (
                  <button
                    key={v}
                    onClick={() => setView(v)}
                    className={`px-2 md:px-3 py-1 text-[11px] md:text-xs font-medium rounded-lg transition-colors ${
                      view === v
                        ? 'bg-blue-600/20 text-blue-300 border border-blue-500/30'
                        : 'text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    {v === 'day' ? 'Day' : v === '3-day' ? '3-Day' : 'Week'}
                  </button>
                ))}
              </div>

              <button
                onClick={() => setShowTodos((s) => !s)}
                className={`px-2.5 md:px-3 py-1.5 md:py-2 rounded-xl text-[11px] md:text-xs font-medium border transition-colors flex items-center gap-1.5 ${
                  showTodos
                    ? 'bg-amber-500/15 border-amber-500/30 text-amber-300'
                    : 'bg-[#18181C] border-[#27272A] text-zinc-400'
                }`}
                title="Tampilkan/sembunyikan todo di kalender"
              >
                <ListTodo className="w-3.5 h-3.5" /> Todo
              </button>

              <button
                onClick={() => setIsModalOpen(true)}
                className="bg-blue-600 hover:bg-blue-500 text-white text-[11px] md:text-xs font-medium px-3 md:px-4 py-1.5 md:py-2 rounded-xl flex items-center gap-1.5 transition-all shadow-[0_0_15px_rgba(59,130,246,0.3)]"
              >
                <Plus className="w-4 h-4" /> Add Event
              </button>
            </div>
          </div>

          <div className="flex items-center gap-1.5 px-3 py-2 border-b border-[#27272A] overflow-x-auto custom-scrollbar">
            <span className="text-[9px] font-mono text-zinc-500 uppercase tracking-wider shrink-0">Show</span>
            {catChips.map((chip) => {
              const hidden = hiddenCats.has(chip.key);
              return (
                <button
                  key={chip.key}
                  onClick={() => toggleCat(chip.key)}
                  className={`shrink-0 flex items-center gap-1.5 px-2 py-0.5 rounded-full border text-[10px] transition-all ${
                    chip.kind === 'task' ? 'border-dashed' : ''
                  } ${
                    hidden
                      ? 'opacity-40 line-through border-[#27272A] text-zinc-500 bg-[#121215]'
                      : 'border-[#27272A] text-zinc-300 bg-[#18181C] hover:border-blue-500/40'
                  }`}
                >
                  <span className="w-1.5 h-1.5 rounded-full" style={{ backgroundColor: chip.color }} />
                  {chip.kind === 'task' && <span className="text-[8px] font-mono text-zinc-500">T</span>}
                  {chip.label}
                </button>
              );
            })}
          </div>

          {/* Grid */}
          <div ref={scrollRef} className="flex-1 overflow-auto custom-scrollbar relative">
            <div className="min-w-[700px] flex flex-col relative" style={{ height: `${HOURS * PIXELS_PER_HOUR + 60}px` }}>
              {/* Sticky Header Tanggal */}
              <div className="flex border-b border-[#27272A] sticky top-0 bg-[#121215] z-30">
                <div className="w-12 md:w-16 shrink-0 border-r border-[#27272A] bg-[#121215]" />
                {visibleDays.map((day, i) => {
                  const isToday = day.toDateString() === todayStr;
                  return (
                    <div key={i} className="flex-1 min-w-0 text-center py-2 md:py-2.5 border-r border-[#27272A]">
                      <p className="text-[9px] md:text-[10px] text-zinc-500 font-mono mb-0.5 md:mb-1">
                        {day.toLocaleDateString('en-US', { weekday: 'short' }).toUpperCase()}
                      </p>
                      <div className="flex justify-center">
                        <span
                          className={`w-6 h-6 md:w-7 md:h-7 flex items-center justify-center rounded-full text-xs md:text-sm font-bold font-mono ${
                            isToday
                              ? 'bg-blue-500 text-white shadow-[0_0_10px_rgba(59,130,246,0.5)]'
                              : 'text-zinc-200'
                          }`}
                        >
                          {day.getDate()}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Baris All-Day */}
              <div className="flex border-b border-[#27272A] sticky top-[57px] bg-[#121215] z-20 min-h-[42px]">
                <div className="w-12 md:w-16 shrink-0 border-r border-[#27272A] flex items-center justify-end pr-1 md:pr-2">
                  <span className="text-[8px] md:text-[9px] font-bold text-zinc-500 font-mono">ALL-DAY</span>
                </div>
                {visibleDays.map((day, colIndex) => {
                  const dayAllDay = allDayEvents.filter((e) => isSameDay(new Date(e.start_time!), day));
                  return (
                    <div key={colIndex} className="flex-1 min-w-0 border-r border-[#27272A] p-1 space-y-1">
                      {dayAllDay.map((event) => (
                        <button
                          key={event.id}
                          onClick={() => openDetail(event)}
                          className="w-full text-left text-[10px] font-semibold px-2 py-0.5 rounded border truncate transition-transform hover:scale-[1.01]"
                          style={getBlockStyle(event.category)}
                          title={event.title}
                        >
                          {event.title}
                        </button>
                      ))}
                    </div>
                  );
                })}
              </div>

              {/* Grid 24 Jam */}
              <div className="flex flex-1 relative">
                {/* Kolom Label Jam */}
                <div className="w-12 md:w-16 shrink-0 border-r border-[#27272A] bg-[#121215] z-10">
                  {Array.from({ length: HOURS }).map((_, i) => (
                    <div key={i} className="relative" style={{ height: PIXELS_PER_HOUR }}>
                      <span className="absolute -top-1.5 md:-top-2 right-2 text-[9px] md:text-[10px] text-zinc-500 font-mono">
                        {String(i).padStart(2, '0')}:00
                      </span>
                    </div>
                  ))}
                </div>

                {/* Kolom Hari */}
                <div className="flex-1 min-w-0 relative flex">
                  <div className="absolute inset-0 flex flex-col pointer-events-none">
                    {Array.from({ length: HOURS }).map((_, i) => (
                      <div
                        key={i}
                        style={{ height: PIXELS_PER_HOUR }}
                        className="border-b border-[#27272A]/50 w-full"
                      />
                    ))}
                  </div>

                  {visibleDays.map((day, colIndex) => {
                    const dayTimed = timedEvents.filter((e) => isSameDay(new Date(e.start_time!), day));
                    const dayTodos = showTodos
                      ? todoWithDate.filter((e) => isSameDay(new Date(e.start_time!), day))
                      : [];

                    dayTimed.sort(
                      (a, b) => new Date(a.start_time!).getTime() - new Date(b.start_time!).getTime()
                    );

                    type Placed = { ev: Item; top: number; height: number; col: number; totalCols: number };
                    const placed: Placed[] = [];
                    const clusters: Item[][] = [];

                    for (const ev of dayTimed) {
                      const start = new Date(ev.start_time!).getTime();
                      const end = ev.end_time
                        ? new Date(ev.end_time).getTime()
                        : start + 60 * 60 * 1000;

                      let placedInCluster = false;
                      for (const cluster of clusters) {
                        const clusterEnd = Math.max(
                          ...cluster.map((c) =>
                            c.end_time ? new Date(c.end_time).getTime() : new Date(c.start_time!).getTime() + 3600000
                          )
                        );
                        if (start < clusterEnd) {
                          cluster.push(ev);
                          placedInCluster = true;
                          break;
                        }
                      }
                      if (!placedInCluster) clusters.push([ev]);
                    }

                    for (const cluster of clusters) {
                      cluster.forEach((ev, idx) => {
                        const startDate = new Date(ev.start_time!);
                        const endDate = ev.end_time
                          ? new Date(ev.end_time)
                          : new Date(startDate.getTime() + 60 * 60 * 1000);
                        const top = (startDate.getHours() + startDate.getMinutes() / 60) * PIXELS_PER_HOUR;
                        const diffHours = (endDate.getTime() - startDate.getTime()) / (1000 * 60 * 60);
                        const height = Math.max(diffHours * PIXELS_PER_HOUR, 26);
                        placed.push({ ev, top, height, col: idx, totalCols: cluster.length });
                      });
                    }

                    const isTodayCol = day.toDateString() === todayStr;

                    return (
                      <div
                        key={colIndex}
                        className={`flex-1 min-w-0 border-r border-[#27272A]/50 relative ${
                          isTodayCol ? 'bg-blue-500/[0.03]' : ''
                        }`}
                      >
                        {placed.map(({ ev, top, height, col, totalCols }) => {
                          // ✅ INDENT lebih lebar biar judul event belakang tetap kebaca
                          const INDENT = 16;
                          // ✅ stagger vertikal kecil biar efek cascade terasa diagonal
                          const VERTICAL_STAGGER = 2;

                          const leftPx = 2 + col * INDENT;
                          const rightPx = 2;
                          const verticalOffset = totalCols > 1 ? col * VERTICAL_STAGGER : 0;
                          const topPx = top + verticalOffset;
                          const adjustedHeight = Math.max(height - verticalOffset, 24);

                          const isHovered = hoveredEventId === ev.id;
                          const baseStyle = getBlockStyle(ev.category);

                          return (
                            <button
                              key={ev.id}
                              onClick={() => openDetail(ev)}
                              onMouseEnter={canHover ? () => setHoveredEventId(ev.id) : undefined}
                              onMouseLeave={canHover ? () => setHoveredEventId((cur) => (cur === ev.id ? null : cur)) : undefined}
                              title={`${ev.title} — ${formatEventTimeRange(ev)}`}
                              className="absolute text-left rounded-md border px-1 py-1 overflow-hidden transition-all hover:scale-[1.01] flex flex-col items-start justify-start"
                              style={{
                                ...baseStyle,
                                top: `${topPx}px`,
                                height: `${adjustedHeight}px`,
                                left: `${leftPx}px`,
                                right: `${rightPx}px`,
                                zIndex: canHover && isHovered ? 999 : 10 + col,
                              }}
                            >
                              <div className="text-[10px] font-bold leading-tight truncate w-full">
                                {ev.title}
                              </div>
                              {height > 30 && (
                                <div className="text-[8px] opacity-80 font-mono truncate w-full">
                                  {formatEventTimeRange(ev)}
                                </div>
                              )}
                            </button>
                          );
                        })}

                        {dayTodos.map((todo, idx) => {
                          const d = new Date(todo.start_time!);
                          const top = (d.getHours() + d.getMinutes() / 60) * PIXELS_PER_HOUR;
                          return (
                            <button
                              key={todo.id}
                              onClick={() => openDetail(todo)}
                              className="absolute left-1 right-1 rounded-md border px-1.5 py-1 text-left overflow-hidden transition-all hover:z-30 flex items-center gap-1"
                              style={{ ...getTodoStyle(todo, taskLabelColorMap), top: `${top + idx * 4}px`, height: '26px', zIndex: 15 }}
                            >
                              <span className="text-[8px] font-bold text-amber-400 shrink-0">✓</span>
                              <span className="text-[9px] font-medium truncate">{todo.title}</span>
                            </button>
                          );
                        })}
                      </div>
                    );
                  })}
                </div>

                {/* ==== NOW INDICATOR (aligned: badge di kolom label, line mulai dari day columns) ==== */}
                {visibleDays.some((d) => d.toDateString() === todayStr) && (
                  <div
                    className="absolute left-0 right-0 z-20 flex items-center pointer-events-none"
                    style={{ top: `${nowTop}px` }}
                  >
                    <div className="w-12 md:w-16 flex justify-end pr-0.5 md:pr-1">
                      <span className="text-[9px] font-bold bg-blue-500 text-white px-1.5 py-0.5 rounded-full font-mono shadow-[0_0_10px_rgba(59,130,246,0.6)]">
                        {nowLabel}
                      </span>
                    </div>
                    <div className="flex-1 flex items-center">
                      <div className="w-2 h-2 rounded-full bg-blue-500 -ml-1 shadow-[0_0_8px_rgba(59,130,246,0.8)]" />
                      <div className="flex-1 h-[1.5px] bg-blue-500 shadow-[0_0_8px_rgba(59,130,246,0.8)]" />
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>

      <AddEventModal isOpen={isModalOpen} onClose={() => setIsModalOpen(false)} />
      <AddEventModal
        isOpen={isEditModalOpen}
        onClose={() => { setIsEditModalOpen(false); setEditingItem(null); }}
        mode={editingItem?.type === 'task' ? 'task' : 'event'}
        editItem={editingItem}
      />

      {/* ================= DETAIL MODAL / BOTTOM SHEET ================= */}
      <div
        className={`fixed inset-0 bg-black/60 backdrop-blur-sm z-[9998] transition-opacity ${
          isDetailOpen ? 'opacity-100' : 'opacity-0 pointer-events-none'
        }`}
        onClick={() => setIsDetailOpen(false)}
      />
      <div
        className={`fixed z-[9999] bg-[#121215] border border-[#27272A] transition-all duration-300 ${
          isDetailOpen
            ? 'opacity-100 translate-y-0 lg:scale-100'
            : 'opacity-0 translate-y-10 lg:scale-95 pointer-events-none'
        } bottom-0 left-0 right-0 rounded-t-2xl p-6 pb-8 lg:bottom-auto lg:top-1/2 lg:left-1/2 lg:-translate-x-1/2 lg:-translate-y-1/2 lg:w-[460px] lg:rounded-2xl`}
      >
        {selectedEvent && (
          <>
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-[10px] font-bold text-zinc-500 tracking-wider font-mono">
                {selectedEvent.type === 'task' ? 'TODO DETAILS' : 'EVENT DETAILS'}
              </h2>
              <button
                onClick={() => setIsDetailOpen(false)}
                className="w-7 h-7 rounded-full bg-[#18181C] flex items-center justify-center text-zinc-400 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <h3 className="text-xl font-bold text-white mb-3">{selectedEvent.title}</h3>

            <div className="flex flex-wrap items-center gap-2 mb-4">
              <div className="flex items-center gap-2 text-xs text-zinc-300 font-mono bg-[#18181C] border border-[#27272A] px-3 py-1.5 rounded-lg">
                <Clock className="w-3.5 h-3.5 text-blue-400" />
                {selectedEvent.start_time
                  ? new Date(selectedEvent.start_time).toLocaleString('en-US', {
                      weekday: 'short',
                      month: 'short',
                      day: 'numeric',
                      hour: selectedEvent.is_all_day ? undefined : '2-digit',
                      minute: selectedEvent.is_all_day ? undefined : '2-digit',
                      hour12: false,
                    })
                  : 'No date'}
                {selectedEvent.is_all_day ? ' (All Day)' : ''}
              </div>

              <span className="text-[10px] font-bold px-2.5 py-1 rounded-md bg-blue-500/15 text-blue-300 border border-blue-500/30">
                {selectedEvent.category || 'GENERAL'}
              </span>
            </div>

            {selectedEvent.metadata?.Notes && (
              <div className="mb-4">
                <p className="text-[10px] font-bold text-zinc-500 tracking-wider mb-1 font-mono">NOTES</p>
                <div className="bg-[#18181C] border border-[#27272A] p-3 rounded-lg text-xs text-zinc-300 whitespace-pre-wrap">
                  {selectedEvent.metadata.Notes}
                </div>
              </div>
            )}

            {selectedEvent.metadata?.Location && (
              <div className="flex items-center gap-2 text-xs text-zinc-400 mb-4">
                <MapPin className="w-4 h-4 text-zinc-500" /> {selectedEvent.metadata.Location}
              </div>
            )}

            <div className="flex items-center justify-between mt-4 pt-4 border-t border-[#27272A]">
              <button
                onClick={() => { setEditingItem(selectedEvent); setIsEditModalOpen(true); setIsDetailOpen(false); }}
                className="flex items-center gap-1.5 text-xs text-blue-300 hover:text-blue-200 bg-blue-500/10 border border-blue-500/30 px-3 py-1.5 rounded-lg transition-colors">
                ✏️ Edit
              </button>
              <span className="text-[10px] font-mono text-zinc-500">
                Status: {selectedEvent.status || 'Not Started'}
              </span>
              {selectedEvent.gcal_event_id && (
                <span className="text-[10px] font-mono text-emerald-400 bg-emerald-500/10 border border-emerald-500/30 px-2 py-1 rounded-md">
                  Google Calendar Synced
                </span>
              )}
            </div>
          </>
        )}
      </div>
    </AppLayout>
  );
}