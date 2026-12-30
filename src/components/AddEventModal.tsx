'use client';

import { useEffect, useState } from 'react';
import { X, Plus, Trash2, FolderPlus, Check } from 'lucide-react';
import { db, type RecurrenceRule, type Item } from '@/lib/db';
import { syncFromCloud, softDeleteItem } from '@/lib/sync';
import { v4 as uuidv4 } from 'uuid';
import RecurrenceEditor, { recurrenceSummary } from './RecurrenceEditor';
import { useLiveQuery } from 'dexie-react-hooks';

export default function AddEventModal({
  isOpen, onClose, mode = 'event', editItem = null,
}: {
  isOpen: boolean;
  onClose: () => void;
  mode?: 'event' | 'task';
  editItem?: Item | null;
}) {
  const isEdit = !!editItem;
  const effectiveMode = editItem ? (editItem.type === 'task' ? 'task' : 'event') : mode;
  const isEvent = effectiveMode === 'event';

  const [title, setTitle] = useState('');
  const [category, setCategory] = useState('');
  const [date, setDate] = useState('');
  const [time, setTime] = useState('');
  const [endTime, setEndTime] = useState('');
  const [dueTime, setDueTime] = useState('');
  const [reminder, setReminder] = useState('');
  const [notes, setNotes] = useState('');
  const [isAllDay, setIsAllDay] = useState(false);
  const [recurrence, setRecurrence] = useState<RecurrenceRule | null>(null);
  const [parentId, setParentId] = useState<string>('');
  const [creatingParent, setCreatingParent] = useState(false);
  const [newParentName, setNewParentName] = useState('');
  const [isProject, setIsProject] = useState(false);

  const eventCategories = useLiveQuery(() => db.categories.toArray()) || [];
  const taskLabels = useLiveQuery(() => db.taskLabels.toArray()) || [];
  const allItemsForParent = useLiveQuery(
    () => db.items.filter((i) => !i.deleted_at && (i.is_project || i.type === 'task')).toArray()
  ) || [];

  const options = isEvent
    ? eventCategories.map((c) => c.name)
    : taskLabels.map((l) => l.name);

  const anchorMs = (() => {
    if (!date) return null;
    if (isEvent) {
      if (isAllDay) return new Date(`${date}T00:00:00`).getTime();
      return new Date(`${date}T${time || '00:00'}:00`).getTime();
    }
    // task
    return new Date(`${date}T${time || '00:00'}:00`).getTime();
  })();

  const setReminderPreset = (minutesBefore: number) => {
    if (!anchorMs) return;
    const target = new Date(anchorMs - minutesBefore * 60000);
    const local = new Date(target.getTime() - target.getTimezoneOffset() * 60000);
    setReminder(local.toISOString().slice(0, 16));
  };

  // Prefill saat edit
  useEffect(() => {
    if (!isOpen) return;
    if (editItem) {
      setTitle(editItem.title || '');
      setCategory(editItem.category || '');
      setNotes(editItem.metadata?.Notes || '');
      setDueTime(editItem.metadata?.due_time || '');
      if (editItem.metadata?.reminder) {
        const d = new Date(editItem.metadata.reminder);
        if (!isNaN(d.getTime())) {
          const local = new Date(d.getTime() - d.getTimezoneOffset() * 60000);
          setReminder(local.toISOString().slice(0, 16));
        } else setReminder('');
      } else setReminder('');
      setParentId(editItem.parent_id || '');
      setIsProject(!!editItem.is_project);
      setRecurrence(editItem.recurrence || null);
      setIsAllDay(!!editItem.is_all_day);

      if (editItem.start_time) {
        const sd = new Date(editItem.start_time);
        setDate(`${sd.getFullYear()}-${String(sd.getMonth() + 1).padStart(2, '0')}-${String(sd.getDate()).padStart(2, '0')}`);
        if (!editItem.is_all_day) {
          setTime(`${String(sd.getHours()).padStart(2, '0')}:${String(sd.getMinutes()).padStart(2, '0')}`);
        } else setTime('');
      } else {
        setDate(''); setTime('');
      }
      if (editItem.end_time && !editItem.is_all_day) {
        const ed = new Date(editItem.end_time);
        setEndTime(`${String(ed.getHours()).padStart(2, '0')}:${String(ed.getMinutes()).padStart(2, '0')}`);
      } else setEndTime('');
    } else {
      setTitle(''); setCategory(''); setDate(''); setTime(''); setEndTime('');
      setDueTime(''); setReminder(''); setNotes(''); setIsAllDay(false);
      setRecurrence(null); setParentId(''); setIsProject(false);
      setCreatingParent(false); setNewParentName('');
    }
  }, [isOpen, editItem, mode]);

  useEffect(() => {
    if (isOpen && !editItem && !category && options.length > 0) setCategory(options[0]);
  }, [isOpen, editItem, category, options]);

  useEffect(() => {
    if (isOpen) document.body.dataset.modalOpen = 'true';
    else delete document.body.dataset.modalOpen;
    return () => { delete document.body.dataset.modalOpen; };
  }, [isOpen]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;

    let start_time: string | null = null;
    let end_time: string | null = null;

    if (date) {
      if (isEvent) {
        if (isAllDay) {
          start_time = new Date(`${date}T00:00:00`).toISOString();
          end_time = new Date(`${date}T23:59:59`).toISOString();
        } else {
          const startDate = new Date(`${date}T${time || '00:00'}:00`);
          start_time = startDate.toISOString();
          if (endTime) {
            const endDate = new Date(`${date}T${endTime}:00`);
            if (endDate.getTime() <= startDate.getTime()) endDate.setDate(endDate.getDate() + 1);
            end_time = endDate.toISOString();
          } else {
            end_time = new Date(startDate.getTime() + 60 * 60 * 1000).toISOString();
          }
        }
      } else {
        const startDate = new Date(`${date}T${time || '00:00'}:00`);
        start_time = startDate.toISOString();
        end_time = null;
      }
    }

    const finalCategory = category || options[0] || (isEvent ? 'GENERAL' : 'General');

    // Buat project baru kalau user pilih "__new__"
    let finalParentId: string | null = parentId || null;
    if (creatingParent && newParentName.trim()) {
      const newProjectId = uuidv4();
      await db.items.add({
        id: newProjectId,
        title: newParentName.trim(),
        type: 'task',
        category: finalCategory,
        status: 'Not Started',
        priority: 'Medium',
        is_all_day: false,
        is_project: true,
        metadata: {},
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
        deleted_at: null,
        sync_status: 'pending',
      });
      finalParentId = newProjectId;
    }

    const reminderIso = reminder ? new Date(reminder).toISOString() : null;

    let finalReminderAt: string | null = reminderIso;
    if (!finalReminderAt) {
      if (isEvent && isAllDay && date) {
        finalReminderAt = new Date(`${date}T08:00:00`).toISOString();
      } else if (start_time) {
        finalReminderAt = start_time;
      }
    }

    const baseMeta: any = { Notes: notes, reminder: reminderIso };
    if (!isEvent && dueTime) baseMeta.due_time = dueTime;
    if (!isEvent && time) baseMeta.todo_time = time;

    const payload = {
      title,
      type: (isEvent ? 'event' : 'task') as 'event' | 'task',
      category: finalCategory,
      start_time,
      end_time,
      is_all_day: isEvent ? (isAllDay || !time) : false,
      reminder_at: finalReminderAt,
      metadata: { ...(editItem?.metadata || {}), ...baseMeta },
      parent_id: finalParentId,
      is_project: isEvent ? false : isProject,
      recurrence: recurrence || null,
      updated_at: new Date().toISOString(),
      sync_status: 'pending' as const,
    };

    if (isEdit && editItem) {
      await db.items.update(editItem.id, payload);
    } else {
      const newItem = {
        id: uuidv4(),
        ...payload,
        status: 'Not Started',
        priority: 'Medium',
        created_at: new Date().toISOString(),
        deleted_at: null,
      };
      await db.items.add(newItem);
    }

    onClose();
    syncFromCloud();
  };

  const handleDelete = async () => {
    if (!editItem) return;
    if (!confirm('Hapus item ini?')) return;
    await softDeleteItem(editItem.id);
    onClose();
  };

  return (
    <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-[100] flex items-center justify-center p-4">
      <div className="bg-[#121215] border border-[#27272A] rounded-2xl w-full max-w-md p-5 shadow-2xl max-h-[90vh] overflow-y-auto custom-scrollbar">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-lg font-semibold text-white">
            {isEdit ? (isEvent ? 'Edit Event' : 'Edit Task') : (isEvent ? 'Tambah Event Baru' : 'Tambah Task Baru')}
          </h2>
          <button onClick={onClose} className="text-zinc-400 hover:text-white"><X className="w-5 h-5" /></button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-2.5">
          <div>
            <label className="block text-xs font-bold text-zinc-500 mb-1 font-mono">JUDUL</label>
            <input type="text" value={title} onChange={(e) => setTitle(e.target.value)}
              placeholder={isEvent ? 'Misal: Ujian Fisika' : 'Misal: Belajar Bab 3'}
              className="w-full bg-[#18181C] border border-[#27272A] rounded-xl px-3 py-1.5 text-sm text-white focus:outline-none focus:border-blue-500" autoFocus />
          </div>

          <div>
            <label className="block text-xs font-bold text-zinc-500 mb-1 font-mono">
              {isEvent ? 'KATEGORI EVENT' : 'KATEGORI TASK'}
            </label>
            <select value={category || options[0] || ''} onChange={(e) => setCategory(e.target.value)}
              className="w-full bg-[#18181C] border border-[#27272A] rounded-xl px-3 py-1.5 text-sm text-white focus:outline-none focus:border-blue-500">
              {options.length === 0 && <option value="">— Belum ada —</option>}
              {options.map((opt) => <option key={opt} value={opt}>{opt}</option>)}
            </select>
          </div>

          {/* MODE PROJECT (task only) — lebih jelas dari "Jadikan project container" */}
          {!isEvent && (
            <div>
              <label className="block text-xs font-bold text-zinc-500 mb-1 font-mono">TIPE</label>
              <div className="grid grid-cols-2 gap-2">
                <button type="button" onClick={() => setIsProject(false)}
                  className={`py-2 rounded-xl border text-xs font-medium transition-colors ${!isProject ? 'bg-blue-600/20 border-blue-500 text-blue-400' : 'bg-[#18181C] border-[#27272A] text-zinc-400'}`}>
                  Task biasa
                </button>
                <button type="button" onClick={() => setIsProject(true)}
                  className={`py-2 rounded-xl border text-xs font-medium transition-colors ${isProject ? 'bg-blue-600/20 border-blue-500 text-blue-400' : 'bg-[#18181C] border-[#27272A] text-zinc-400'}`}>
                  Project (wadah)
                </button>
              </div>
              <p className="text-[10px] text-zinc-500 mt-1">
                Project = wadah untuk subtask. Bisa dipilih sebagai parent di form lain.
              </p>
            </div>
          )}

          {isEvent ? (
            <>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-xs font-bold text-zinc-500 mb-1 font-mono">TANGGAL</label>
                  <input type="date" value={date} onChange={(e) => setDate(e.target.value)}
                    className="w-full bg-[#18181C] border border-[#27272A] rounded-xl px-3 py-1.5 text-sm text-white focus:outline-none focus:border-blue-500 [color-scheme:dark]" />
                </div>
                <div>
                  <label className="block text-xs font-bold text-zinc-500 mb-1 font-mono">SEPANJANG HARI?</label>
                  <button type="button" onClick={() => setIsAllDay(!isAllDay)}
                    className={`w-full py-2 rounded-xl border text-xs font-medium transition-colors ${isAllDay ? 'bg-blue-600/20 border-blue-500 text-blue-400' : 'bg-[#18181C] border-[#27272A] text-zinc-400'}`}>
                    {isAllDay ? 'Ya, All Day' : 'Tidak (Pakai Jam)'}
                  </button>
                </div>
              </div>

              {!isAllDay && (
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-xs font-bold text-zinc-500 mb-1 font-mono">JAM MULAI</label>
                    <input type="time" value={time} onChange={(e) => setTime(e.target.value)}
                      className="w-full bg-[#18181C] border border-[#27272A] rounded-xl px-3 py-1.5 text-sm text-white focus:outline-none focus:border-blue-500 [color-scheme:dark]" />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-zinc-500 mb-1 font-mono">JAM SELESAI</label>
                    <input type="time" value={endTime} onChange={(e) => setEndTime(e.target.value)}
                      className="w-full bg-[#18181C] border border-[#27272A] rounded-xl px-3 py-1.5 text-sm text-white focus:outline-none focus:border-blue-500 [color-scheme:dark]" />
                  </div>
                </div>
              )}
            </>
          ) : (
            <>
              <div>
                <label className="block text-xs font-bold text-zinc-500 mb-1 font-mono">DUE DATE</label>
                <input type="date" value={date} onChange={(e) => setDate(e.target.value)}
                  className="w-full bg-[#18181C] border border-[#27272A] rounded-xl px-3 py-1.5 text-sm text-white focus:outline-none focus:border-blue-500 [color-scheme:dark]" />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-xs font-bold text-zinc-500 mb-1 font-mono">TODO TIME</label>
                  <input type="time" value={time} onChange={(e) => setTime(e.target.value)}
                    className="w-full bg-[#18181C] border border-[#27272A] rounded-xl px-3 py-1.5 text-sm text-white focus:outline-none focus:border-blue-500 [color-scheme:dark]" />
                </div>
                <div>
                  <label className="block text-xs font-bold text-zinc-500 mb-1 font-mono">DUE TIME</label>
                  <input type="time" value={dueTime} onChange={(e) => setDueTime(e.target.value)}
                    className="w-full bg-[#18181C] border border-[#27272A] rounded-xl px-3 py-1.5 text-sm text-white focus:outline-none focus:border-blue-500 [color-scheme:dark]" />
                </div>
              </div>
            </>
          )}

          <div>
            <label className="block text-xs font-bold text-zinc-500 mb-1 font-mono">REMINDER (OPSIONAL)</label>
            <input type="datetime-local" value={reminder} onChange={(e) => setReminder(e.target.value)}
              className="w-full bg-[#18181C] border border-[#27272A] rounded-xl px-3 py-1.5 text-sm text-white focus:outline-none focus:border-blue-500 [color-scheme:dark]" />
            <div className="flex flex-wrap gap-1 mt-1.5">
              <button type="button" onClick={() => setReminderPreset(1440)} disabled={!anchorMs}
                className="text-[10px] font-mono px-2 py-0.5 rounded border border-[#27272A] text-zinc-400 hover:border-blue-500/40 hover:text-blue-300 disabled:opacity-30">H-1</button>
              <button type="button" onClick={() => setReminderPreset(120)} disabled={!anchorMs}
                className="text-[10px] font-mono px-2 py-0.5 rounded border border-[#27272A] text-zinc-400 hover:border-blue-500/40 hover:text-blue-300 disabled:opacity-30">2 jam</button>
              <button type="button" onClick={() => setReminderPreset(10)} disabled={!anchorMs}
                className="text-[10px] font-mono px-2 py-0.5 rounded border border-[#27272A] text-zinc-400 hover:border-blue-500/40 hover:text-blue-300 disabled:opacity-30">10 mnt</button>
              <button type="button" onClick={() => setReminderPreset(0)} disabled={!anchorMs}
                className="text-[10px] font-mono px-2 py-0.5 rounded border border-[#27272A] text-zinc-400 hover:border-blue-500/40 hover:text-blue-300 disabled:opacity-30">At time</button>
              {reminder && (
                <button type="button" onClick={() => setReminder('')}
                  className="text-[10px] font-mono px-2 py-0.5 rounded border border-rose-500/30 text-rose-400 hover:bg-rose-500/10">Clear</button>
              )}
            </div>
            <p className="text-[10px] text-zinc-500 mt-1">
              {reminder ? 'Reminder eksplisit dipakai.' : isEvent
                ? (isAllDay ? 'Kosong → otomatis jam 08:00 di tanggal mulai.' : 'Kosong → otomatis di start time.')
                : 'Kosong → otomatis di todo time.'}
            </p>
          </div>

          <details className="bg-[#0f0f12] border border-[#27272A] rounded-xl" open={creatingParent || !!recurrence}>
            <summary className="px-3 py-2 text-[11px] font-bold text-zinc-400 font-mono uppercase tracking-wider cursor-pointer select-none list-none flex items-center gap-2">
              <span>▸</span> Advanced — Parent · Repeat
            </summary>
            <div className="px-3 pb-3 pt-1 space-y-3">
              <div>
                <label className="block text-xs font-bold text-zinc-500 mb-1 font-mono">PARENT (PROJECT / SUBTASK)</label>
                <select
                  value={creatingParent ? '__new__' : parentId}
                  onChange={(e) => {
                    if (e.target.value === '__new__') { setCreatingParent(true); setParentId(''); }
                    else { setCreatingParent(false); setParentId(e.target.value); }
                  }}
                  className="w-full bg-[#18181C] border border-[#27272A] rounded-xl px-3 py-1.5 text-sm text-white focus:outline-none focus:border-blue-500">
                  <option value="">— Tidak ada —</option>
                  {allItemsForParent.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.is_project ? 'Project: ' : 'Task: '}{p.title || 'Untitled'}
                    </option>
                  ))}
                  <option value="__new__">➕ Buat project baru...</option>
                </select>

                {creatingParent && (
                  <div className="mt-2">
                    <input type="text" value={newParentName} onChange={(e) => setNewParentName(e.target.value)}
                      placeholder="Nama project baru..."
                      className="w-full bg-[#18181C] border border-blue-500/40 rounded-xl px-3 py-1.5 text-sm text-white focus:outline-none focus:border-blue-500" />
                    <p className="text-[10px] text-zinc-500 mt-1">Project akan otomatis dibuat & dipilih sebagai parent.</p>
                  </div>
                )}
              </div>

              {/* REPEAT — untuk event DAN task */}
              <div>
                <button type="button"
                  onClick={() => setRecurrence(recurrence ? null : { frequency: 'week', interval: 1, byWeekday: [new Date(date || new Date()).getDay()] })}
                  className="w-full flex items-center justify-between bg-[#18181C] border border-[#27272A] hover:border-blue-500/40 rounded-xl px-3 py-1.5 text-sm text-white transition-colors">
                  <span className="text-xs font-bold text-zinc-500 font-mono">REPEAT</span>
                  <span className="text-xs text-zinc-300">{recurrenceSummary(recurrence)}</span>
                </button>
                {recurrence && <div className="mt-2"><RecurrenceEditor value={recurrence} onChange={setRecurrence} /></div>}
              </div>
            </div>
          </details>

          <div>
            <label className="block text-xs font-bold text-zinc-500 mb-1 font-mono">CATATAN (OPSIONAL)</label>
            <textarea value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Catatan tambahan..."
              className="w-full bg-[#18181C] border border-[#27272A] rounded-xl px-3 py-1.5 text-sm text-white focus:outline-none focus:border-blue-500 resize-none h-16" />
          </div>

          <div className="flex items-center gap-2 pt-1">
            {isEdit && (
              <button type="button" onClick={handleDelete}
                className="flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl bg-rose-500/10 border border-rose-500/30 hover:bg-rose-500/20 text-rose-400 text-sm font-medium transition-colors">
                <Trash2 className="w-4 h-4" /> Hapus
              </button>
            )}
            <button type="submit" className="flex-1 bg-blue-600 hover:bg-blue-500 text-white font-semibold py-2.5 rounded-xl flex items-center justify-center gap-2 transition-all">
              <Plus className="w-4 h-4" /> {isEdit ? 'Simpan Perubahan' : (isEvent ? 'Simpan Event' : 'Simpan Task')}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}