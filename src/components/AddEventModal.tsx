'use client';

import { useState } from 'react';
import { X, Plus } from 'lucide-react';
import { db } from '@/lib/db';
import { syncFromCloud } from '@/lib/sync';
import { v4 as uuidv4 } from 'uuid';
import RecurrenceEditor, { recurrenceSummary } from './RecurrenceEditor';
import type { RecurrenceRule, Item } from '@/lib/db';
import { useLiveQuery } from 'dexie-react-hooks';

const CATEGORIES = ['TESTS', 'ASSIGNMENTS', 'CLUBS & ACTS', 'TO & COMPS', 'TRAININGS', 'GENERAL'];

export default function AddEventModal({ isOpen, onClose }: { isOpen: boolean; onClose: () => void }) {
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState(CATEGORIES[0]);
  const [date, setDate] = useState('');
  const [time, setTime] = useState('');
  const [notes, setNotes] = useState('');
  const [isAllDay, setIsAllDay] = useState(false);
  const [recurrence, setRecurrence] = useState<RecurrenceRule | null>(null);
  const [parentId, setParentId] = useState<string>('');
  const [isProject, setIsProject] = useState(false);
  const [dueTime, setDueTime] = useState('');
  const [todoTime, setTodoTime] = useState('');

  const isEvent = !!Date;

  const allItemsForParent = useLiveQuery(() => db.items.filter((i) => !i.deleted_at && (i.is_project || i.type === 'task')).toArray()) || [];
  const parentOptions = allItemsForParent.filter((i) => i.id !== undefined);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;

    let start_time = null;
    let end_time = null;

    if (date) {
      if (isAllDay) {
        // Kalau All Day, set dari jam 00:00 sampai 23:59
        start_time = new Date(`${date}T00:00:00`).toISOString();
        end_time = new Date(`${date}T23:59:59`).toISOString();
      } else {
        // Kalau bukan, pakai jam yang diinput
        const dateTimeStr = time ? `${date}T${time}:00` : `${date}T00:00:00`;
        const startDate = new Date(dateTimeStr);
        start_time = startDate.toISOString();
        const endDate = new Date(startDate.getTime() + 60 * 60 * 1000);
        end_time = endDate.toISOString();
      }
    }

    const newItem = {
      id: uuidv4(),
      title,
      type: (isEvent ? 'event' : 'task') as 'event' | 'task',
      category,
      status: 'Not Started',
      priority: 'Medium',
      start_time,
      end_time,
      is_all_day: isAllDay || (isEvent && !time),
      metadata: {
        Notes: notes,
        ...(dueTime ? { due_time: dueTime } : {}),
        ...(todoTime ? { todo_time: todoTime } : {}),
      },
      parent_id: parentId || null,
      is_project: isProject || false,
      recurrence: recurrence || null,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
      deleted_at: null,
      sync_status: 'pending' as const,
    };

    await db.items.add(newItem);
    
    // Push ke GCal
    const cat = await db.categories.where('name').equals(category).first();
    const gcalId = cat?.gcalId || 'primary';

    if (start_time) {
      try {
        const res = await fetch('/api/sync/push-event', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            title: title,
            start_time: start_time,
            end_time: end_time,
            description: notes,
            calendarId: gcalId,
            isAllDay: isAllDay // Kirim flag ke backend (opsional, kalau backend siap)
          })
        });
        const data = await res.json();
        if (data.success && data.gcalEventId) {
          await db.items.update(newItem.id, { gcal_event_id: data.gcalEventId, gcal_calendar_id: gcalId });
        }
      } catch (err) { console.error(err); }
    }
    
    setTitle(''); setDate(''); setTime(''); setNotes(''); setIsAllDay(false);
    setRecurrence(null); setParentId(''); setIsProject(false); setDueTime(''); setTodoTime('');
    onClose();
    syncFromCloud();
  };

  return (
    <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-[100] flex items-center justify-center p-4">
      <div className="bg-[#121215] border border-[#27272A] rounded-2xl w-full max-w-md p-5 shadow-2xl max-h-[90vh] overflow-y-auto custom-scrollbar">
        <div className="flex items-center justify-between mb-6">
          <h2 className="text-lg font-semibold text-white">Tambah Jadwal Baru</h2>
          <button onClick={onClose} className="text-zinc-400 hover:text-white"><X className="w-5 h-5" /></button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-2.5">
          <div>
            <label className="block text-xs font-bold text-zinc-500 mb-1 font-mono">JUDUL</label>
            <input type="text" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Misal: Ujian Fisika" className="w-full bg-[#18181C] border border-[#27272A] rounded-xl px-3 py-1.5 text-sm text-white focus:outline-none focus:border-blue-500" autoFocus />
          </div>

          <div>
            <label className="block text-xs font-bold text-zinc-500 mb-1 font-mono">KATEGORI</label>
            <select value={category} onChange={(e) => setCategory(e.target.value)} className="w-full bg-[#18181C] border border-[#27272A] rounded-xl px-3 py-1.5 text-sm text-white focus:outline-none focus:border-blue-500">
              {CATEGORIES.map(cat => <option key={cat} value={cat}>{cat}</option>)}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block text-xs font-bold text-zinc-500 mb-1 font-mono">TANGGAL</label>
              <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="w-full bg-[#18181C] border border-[#27272A] rounded-xl px-3 py-1.5 text-sm text-white focus:outline-none focus:border-blue-500 [color-scheme:dark]" />
            </div>
            
            {/* 🛠️ Toggle All Day */}
            <div>
              <label className="block text-xs font-bold text-zinc-500 mb-1 font-mono">SEPANJANG HARI?</label>
              <button 
                type="button" 
                onClick={() => setIsAllDay(!isAllDay)}
                className={`w-full py-2.5 rounded-xl border text-sm font-medium transition-colors ${isAllDay ? 'bg-blue-600/20 border-blue-500 text-blue-400' : 'bg-[#18181C] border-[#27272A] text-zinc-400'}`}
              >
                {isAllDay ? 'Ya, All Day' : 'Tidak (Pakai Jam)'}
              </button>
            </div>
          </div>

          {/* Sembunyikan input jam kalau All Day dipilih */}
          {!isAllDay && (
            <div>
              <label className="block text-xs font-bold text-zinc-500 mb-1 font-mono">JAM</label>
              <input type="time" value={time} onChange={(e) => setTime(e.target.value)} className="w-full bg-[#18181C] border border-[#27272A] rounded-xl px-3 py-1.5 text-sm text-white focus:outline-none focus:border-blue-500 [color-scheme:dark]" />
            </div>
          )}

          <details className="bg-[#0f0f12] border border-[#27272A] rounded-xl">
            <summary className="px-3 py-2 text-[11px] font-bold text-zinc-400 font-mono uppercase tracking-wider cursor-pointer select-none list-none flex items-center gap-2">
              <span>▸</span> Advanced — Due / Todo Time · Parent · Repeat
            </summary>
            <div className="px-3 pb-3 pt-1 space-y-3">

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block text-xs font-bold text-zinc-500 mb-1 font-mono">DUE TIME</label>
              <input type="time" value={dueTime} onChange={(e) => setDueTime(e.target.value)}
                className="w-full bg-[#18181C] border border-[#27272A] rounded-xl px-4 py-2 text-sm text-white focus:outline-none focus:border-blue-500 [color-scheme:dark]" />
            </div>
            <div>
              <label className="block text-xs font-bold text-zinc-500 mb-1 font-mono">TODO TIME</label>
              <input type="time" value={todoTime} onChange={(e) => setTodoTime(e.target.value)}
                className="w-full bg-[#18181C] border border-[#27272A] rounded-xl px-4 py-2 text-sm text-white focus:outline-none focus:border-blue-500 [color-scheme:dark]" />
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-zinc-500 mb-1 font-mono">PARENT (PROJECT / SUBTASK)</label>
            <select value={parentId} onChange={(e) => setParentId(e.target.value)}
              className="w-full bg-[#18181C] border border-[#27272A] rounded-xl px-4 py-2 text-sm text-white focus:outline-none focus:border-blue-500">
              <option value="">— Tidak ada —</option>
              {parentOptions.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.is_project ? 'Project: ' : 'Task: '}{p.title || 'Untitled'}
                </option>
              ))}
            </select>
            {true && (
              <label className="flex items-center gap-2 mt-2 text-xs text-zinc-400 cursor-pointer">
                <input type="checkbox" checked={isProject} onChange={(e) => setIsProject(e.target.checked)} className="accent-blue-500" />
                Jadikan sebagai Project container
              </label>
            )}
          </div>

          {true && (
            <div>
              <button type="button" onClick={() => setRecurrence(recurrence ? null : { frequency: 'week', interval: 1, byWeekday: [new Date(date || new Date()).getDay()] })}
                className="w-full flex items-center justify-between bg-[#18181C] border border-[#27272A] hover:border-blue-500/40 rounded-xl px-4 py-2 text-sm text-white transition-colors">
                <span className="text-xs font-bold text-zinc-500 font-mono">REPEAT</span>
                <span className="text-xs text-zinc-300">{recurrenceSummary(recurrence)}</span>
              </button>
              {recurrence && (
                <div className="mt-2">
                  <RecurrenceEditor value={recurrence} onChange={setRecurrence} />
                </div>
              )}
            </div>
          )}

            </div>
          </details>

          <div>
            <label className="block text-xs font-bold text-zinc-500 mb-1 font-mono">CATATAN (OPSIONAL)</label>
            <textarea value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Catatan tambahan..." className="w-full bg-[#18181C] border border-[#27272A] rounded-xl px-3 py-1.5 text-sm text-white focus:outline-none focus:border-blue-500 resize-none h-16" />
          </div>

          <button type="submit" className="w-full mt-2 bg-blue-600 hover:bg-blue-500 text-white font-semibold py-3 rounded-xl flex items-center justify-center gap-2 transition-all">
            <Plus className="w-5 h-5" /> Simpan Jadwal
          </button>
        </form>
      </div>
    </div>
  );
}