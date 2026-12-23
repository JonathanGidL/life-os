'use client';

import { useEffect, useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, type Item } from '@/lib/db';
import { syncFromCloud } from '@/lib/sync';
import AppLayout from '@/components/layout/AppLayout';
import AddEventModal from '@/components/AddEventModal';
import { Plus, CheckSquare, Square, Clock, Folder, Filter, ArrowUpDown } from 'lucide-react';

export default function TasksPage() {
  const [mounted, setMounted] = useState(false);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<Item | null>(null);
  const [filterLabel, setFilterLabel] = useState<string>('__all');
  const [filterStatus, setFilterStatus] = useState<string>('__all');
  const [groupByParent, setGroupByParent] = useState(true);

  const items = useLiveQuery(() => db.items.filter((i) => i.type === 'task' && !i.deleted_at).toArray()) || [];
  const taskLabels = useLiveQuery(() => db.taskLabels.toArray()) || [];

  useEffect(() => { setMounted(true); syncFromCloud(); }, []);

  const { projects, standalone, childrenByParent } = useMemo(() => {
    const byParent = new Map<string, Item[]>();
    for (const i of items) {
      if (i.parent_id) {
        const arr = byParent.get(i.parent_id) || [];
        arr.push(i);
        byParent.set(i.parent_id, arr);
      }
    }
    const projs = items.filter((i) => i.is_project).sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
    const stand = items.filter((i) => !i.is_project && !i.parent_id).sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
    return { projects: projs, standalone: stand, childrenByParent: byParent };
  }, [items]);

  const matchFilter = (item: Item) => {
    if (filterLabel !== '__all' && item.category !== filterLabel) return false;
    if (filterStatus !== '__all') {
      const done = item.status?.toLowerCase().includes('done') || item.status?.toLowerCase().includes('selesai');
      if (filterStatus === 'done' && !done) return false;
      if (filterStatus === 'pending' && done) return false;
    }
    return true;
  };

  const visibleStandalone = standalone.filter(matchFilter);
  const visibleProjects = projects.filter((p) => {
    const kids = childrenByParent.get(p.id) || [];
    if (!matchFilter(p) && kids.filter(matchFilter).length === 0) return false;
    return true;
  });

  const openEdit = (item: Item) => { setEditingItem(item); setIsModalOpen(true); };
  const openNew = () => { setEditingItem(null); setIsModalOpen(true); };

  if (!mounted) return null;

  const renderTaskCard = (task: Item) => {
    const done = task.status?.toLowerCase().includes('done') || task.status?.toLowerCase().includes('selesai');
    const lbl = taskLabels.find((l) => l.name === task.category);
    const dueTime = task.metadata?.due_time;
    const todoTime = task.metadata?.todo_time;
    const reminder = task.metadata?.reminder;
    const kids = childrenByParent.get(task.id) || [];

    return (
      <div key={task.id} onClick={() => openEdit(task)}
        className="cursor-pointer p-3.5 rounded-xl bg-[#18181C] border border-[#27272A] hover:border-zinc-600 transition-all flex flex-col gap-2">
        <div className="flex items-start gap-3">
          <button className="mt-0.5 shrink-0" onClick={(e) => e.stopPropagation()}>
            {done ? <CheckSquare className="w-4 h-4 text-emerald-400" /> : <Square className="w-4 h-4 text-zinc-500" />}
          </button>
          <div className="flex-1 min-w-0">
            <p className={`text-sm font-medium ${done ? 'line-through text-zinc-500' : 'text-zinc-200'}`}>{task.title}</p>
            <div className="flex items-center gap-2 mt-2 flex-wrap">
              <span className="flex items-center gap-1.5 text-[10px] text-zinc-400 bg-[#121215] border border-[#27272A] px-2 py-0.5 rounded-md">
                <span className="w-1.5 h-1.5 rounded-full" style={{ backgroundColor: lbl?.color || '#71717a' }} />
                {task.category || 'General'}
              </span>
              {task.start_time && (
                <span className="text-[10px] text-zinc-400 font-mono bg-[#121215] border border-[#27272A] px-2 py-0.5 rounded-md">
                  {new Date(task.start_time).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }).toUpperCase()}
                </span>
              )}
              {dueTime && <span className="text-[10px] text-rose-300 font-mono bg-rose-500/10 border border-rose-500/30 px-1.5 py-0.5 rounded-md">due {dueTime}</span>}
              {todoTime && <span className="text-[10px] text-blue-300 font-mono bg-blue-500/10 border border-blue-500/30 px-1.5 py-0.5 rounded-md">@ {todoTime}</span>}
              {reminder && <span className="text-[10px] text-amber-300 font-mono bg-amber-500/10 border border-amber-500/30 px-1.5 py-0.5 rounded-md">🔔 {new Date(reminder).toLocaleDateString()}</span>}
            </div>
          </div>
        </div>
        {kids.length > 0 && (
          <div className="ml-7 pl-3 border-l border-[#27272A] space-y-1">
            {kids.map((k) => {
              const kd = k.status?.toLowerCase().includes('done') || k.status?.toLowerCase().includes('selesai');
              return (
                <div key={k.id} className="flex items-center gap-2 text-[11px] py-0.5 cursor-pointer hover:text-white"
                  onClick={(e) => { e.stopPropagation(); openEdit(k); }}>
                  {kd ? <CheckSquare className="w-3 h-3 text-emerald-400 shrink-0" /> : <Square className="w-3 h-3 text-zinc-500 shrink-0" />}
                  <span className={kd ? 'line-through text-zinc-500' : 'text-zinc-400'}>{k.title}</span>
                </div>
              );
            })}
          </div>
        )}
      </div>
    );
  };

  return (
    <AppLayout>
      <div className="mb-6">
        <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4 mb-4">
          <div>
            <h1 className="text-2xl font-bold text-white tracking-tight">All Tasks</h1>
            <p className="text-sm text-zinc-400">Semua task & project dari semua kategori.</p>
          </div>
          <button onClick={openNew}
            className="bg-blue-600 hover:bg-blue-500 text-white text-sm font-medium px-4 py-2 rounded-xl flex items-center gap-2 transition-all shadow-[0_0_15px_rgba(59,130,246,0.3)]">
            <Plus className="w-4 h-4" /> Add Task
          </button>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <button onClick={() => setFilterLabel('__all')}
            className={`px-3 py-1 rounded-lg text-[11px] font-medium border transition-all ${filterLabel === '__all' ? 'bg-blue-500/20 text-blue-300 border-blue-500/30' : 'text-zinc-400 border-[#27272A] hover:text-zinc-200'}`}>
            All Labels
          </button>
          {taskLabels.map((l) => (
            <button key={l.id} onClick={() => setFilterLabel(l.name)}
              className="px-3 py-1 rounded-lg text-[11px] font-medium border transition-all flex items-center gap-1.5"
              style={{
                backgroundColor: filterLabel === l.name ? l.color + '30' : 'transparent',
                borderColor: filterLabel === l.name ? l.color : '#27272A',
                color: filterLabel === l.name ? l.color : '#a1a1aa',
              }}>
              <span className="w-1.5 h-1.5 rounded-full" style={{ backgroundColor: l.color }} />
              {l.name}
            </button>
          ))}
          <div className="w-px h-5 bg-[#27272A] mx-1"></div>
          <select value={filterStatus} onChange={(e) => setFilterStatus(e.target.value)}
            className="bg-[#18181C] border border-[#27272A] rounded-lg px-2 py-1 text-[11px] text-zinc-300 focus:outline-none focus:border-blue-500">
            <option value="__all">Semua Status</option>
            <option value="pending">Pending</option>
            <option value="done">Done</option>
          </select>
          <button onClick={() => setGroupByParent((g) => !g)}
            className={`px-3 py-1 rounded-lg text-[11px] font-medium border transition-all ${groupByParent ? 'bg-blue-500/20 text-blue-300 border-blue-500/30' : 'text-zinc-400 border-[#27272A] hover:text-zinc-200'}`}>
            <Folder className="w-3 h-3 inline mr-1" /> Group by Project
          </button>
        </div>
      </div>

      {/* Projects + children */}
      {groupByParent && visibleProjects.length > 0 && (
        <div className="mb-6 space-y-3">
          {visibleProjects.map((p) => {
            const kids = (childrenByParent.get(p.id) || []).filter(matchFilter);
            const lbl = taskLabels.find((l) => l.name === p.category);
            return (
              <div key={p.id} className="p-4 rounded-2xl bg-[#121215] border border-blue-500/30">
                <div className="flex items-center gap-2 mb-3 cursor-pointer" onClick={() => openEdit(p)}>
                  <span className="text-[9px] font-mono font-bold px-1.5 py-0.5 rounded bg-blue-500/20 text-blue-300 border border-blue-500/30">PROJECT</span>
                  <p className="text-sm font-semibold text-white">{p.title}</p>
                  <span className="text-[10px] font-mono text-zinc-500">{kids.length}</span>
                  <span className="ml-auto flex items-center gap-1.5 text-[10px] text-zinc-400 bg-[#18181C] border border-[#27272A] px-2 py-0.5 rounded-md">
                    <span className="w-1.5 h-1.5 rounded-full" style={{ backgroundColor: lbl?.color || '#71717a' }} />
                    {p.category}
                  </span>
                </div>
                {kids.length === 0 ? (
                  <p className="text-[11px] text-zinc-500 pl-2">Belum ada subtask.</p>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                    {kids.map((k) => renderTaskCard(k))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Standalone tasks */}
      {visibleStandalone.length === 0 && (!groupByParent || visibleProjects.length === 0) ? (
        <div className="py-12 text-center text-zinc-500 text-sm">
          Belum ada task. Klik &quot;Add Task&quot; untuk membuat.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {visibleStandalone.map((t) => renderTaskCard(t))}
        </div>
      )}

      <AddEventModal isOpen={isModalOpen} onClose={() => { setIsModalOpen(false); setEditingItem(null); }}
        mode="task" editItem={editingItem} />
    </AppLayout>
  );
}