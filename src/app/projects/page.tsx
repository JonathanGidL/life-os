'use client';
import { useState, useEffect, useMemo } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, type Item } from '@/lib/db';
import AppLayout from '@/components/layout/AppLayout';
import AddEventModal from '@/components/AddEventModal';
import { Plus, FolderOpen, Calendar, CheckSquare, FileText } from 'lucide-react';

export default function ProjectsPage() {
  const [mounted, setMounted] = useState(false);
  const [editingItem, setEditingItem] = useState<Item | null>(null);
  const [isModalOpen, setIsModalOpen] = useState(false);

  const items = useLiveQuery(() => db.items.filter((i) => !i.deleted_at).toArray()) || [];

  useEffect(() => setMounted(true), []);

  const { projects, childrenByParent } = useMemo(() => {
    const byParent = new Map<string, Item[]>();
    for (const i of items) {
      if (i.parent_id) {
        const arr = byParent.get(i.parent_id) || [];
        arr.push(i);
        byParent.set(i.parent_id, arr);
      }
    }
    const projs = items.filter((i) => i.is_project).sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
    return { projects: projs, childrenByParent: byParent };
  }, [items]);

  if (!mounted) return null;

  return (
    <AppLayout>
      <div className="mb-6 flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-white">Projects</h1>
          <p className="text-sm text-zinc-400">Semua project — gabungan event & task.</p>
        </div>
        <button onClick={() => { setEditingItem(null); setIsModalOpen(true); }}
          className="bg-blue-600 hover:bg-blue-500 text-white text-sm font-medium px-4 py-2 rounded-xl flex items-center gap-2">
          <Plus className="w-4 h-4" /> Add Project
        </button>
      </div>

      {projects.length === 0 ? (
        <p className="text-center text-zinc-500 py-12 text-sm">Belum ada project.</p>
      ) : (
        <div className="space-y-4">
          {projects.map((p) => {
            const kids = childrenByParent.get(p.id) || [];
            const events = kids.filter((k) => k.type === 'event');
            const tasks = kids.filter((k) => k.type === 'task');
            return (
              <div key={p.id} className="p-5 rounded-2xl bg-[#121215] border border-blue-500/30">
                <div className="flex items-center gap-3 mb-4 cursor-pointer" onClick={() => { setEditingItem(p); setIsModalOpen(true); }}>
                  <FolderOpen className="w-5 h-5 text-blue-400" />
                  <h2 className="text-lg font-bold text-white">{p.title}</h2>
                  <span className="text-[10px] font-mono text-zinc-500 ml-auto">
                    {events.length} events · {tasks.length} tasks
                  </span>
                </div>
                {events.length > 0 && (
                  <div className="mb-3">
                    <p className="text-[10px] font-mono text-zinc-500 uppercase mb-2">EVENTS</p>
                    <div className="space-y-1 pl-2 border-l border-blue-500/30">
                      {events.map((e) => (
                        <div key={e.id} className="flex items-center gap-2 text-sm text-zinc-300 py-1 cursor-pointer hover:text-white"
                          onClick={() => { setEditingItem(e); setIsModalOpen(true); }}>
                          <Calendar className="w-3 h-3 text-zinc-500" />
                          {e.title}
                          {e.start_time && <span className="text-[10px] text-zinc-500 font-mono ml-auto">{new Date(e.start_time).toLocaleDateString()}</span>}
                        </div>
                      ))}
                    </div>
                  </div>
                )}
                {tasks.length > 0 && (
                  <div>
                    <p className="text-[10px] font-mono text-zinc-500 uppercase mb-2">TASKS</p>
                    <div className="space-y-1 pl-2 border-l border-blue-500/30">
                      {tasks.map((t) => (
                        <div key={t.id} className="flex items-center gap-2 text-sm text-zinc-300 py-1 cursor-pointer hover:text-white"
                          onClick={() => { setEditingItem(t); setIsModalOpen(true); }}>
                          <CheckSquare className="w-3 h-3 text-zinc-500" />
                          {t.title}
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      <AddEventModal isOpen={isModalOpen} onClose={() => { setIsModalOpen(false); setEditingItem(null); }}
        mode={editingItem?.type === 'task' || editingItem?.is_project ? 'task' : 'event'}
        editItem={editingItem} />
    </AppLayout>
  );
}