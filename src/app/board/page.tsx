'use client';

import { useState, useEffect, useMemo } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '@/lib/db';
import { syncFromCloud } from '@/lib/sync';
import { DragDropContext, Droppable, Draggable, DropResult } from '@hello-pangea/dnd';
import { Plus, GripVertical } from 'lucide-react';
import AddEventModal from '@/components/AddEventModal';
import AppLayout from '@/components/layout/AppLayout';
import { getPillClass, resolvePillStyle } from '@/lib/field-utils';

export default function KanbanPage() {
  const [mounted, setMounted] = useState(false);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [category, setCategory] = useState<string>('');

  const categories = useLiveQuery(() => db.categories.toArray()) || [];
  const allItems = useLiveQuery(() => db.items.filter((i) => !i.deleted_at && i.type !== 'note').toArray()) || [];
  const fields = useLiveQuery(() => db.fields.toArray()) || [];

  useEffect(() => { setMounted(true); syncFromCloud(); }, []);
  useEffect(() => { if (!category && categories.length > 0) setCategory(categories[0].name); }, [categories, category]);

  const statusField = useMemo(() => fields.find((f) => f.categoryName === category && f.name === '__status_options'), [fields, category]);

  const columns = useMemo(() => {
    const fromField = statusField?.options || [];
    const fromItems = allItems.filter((i) => i.category?.toUpperCase() === category.toUpperCase()).map((i) => i.status).filter(Boolean) as string[];
    const defaults = ['Not Started', 'In Progress', 'Done'];
    return Array.from(new Set([...(fromField.length ? fromField : defaults), ...fromItems]));
  }, [statusField, allItems, category]);

  const colorMap = statusField?.optionColors || {};

  const itemsInCategory = useMemo(
    () => allItems.filter((i) => i.category?.toUpperCase() === category.toUpperCase()),
    [allItems, category]
  );

  const onDragEnd = async (result: DropResult) => {
    if (!result.destination || result.destination.droppableId === result.source.droppableId) return;
    await db.items.update(result.draggableId, {
      status: result.destination.droppableId,
      updated_at: new Date().toISOString(),
      sync_status: 'pending',
    });
    syncFromCloud();
  };

  if (!mounted) return null;

  return (
    <AppLayout>
      <header className="flex flex-col md:flex-row items-start md:items-center justify-between mb-8 gap-4">
        <div>
          <h1 className="text-2xl font-bold text-white tracking-tight">Kanban Board</h1>
          <p className="text-sm text-zinc-400">Drag & drop untuk mengubah status. Kolom mengikuti label status kategori.</p>
        </div>
        <div className="flex items-center gap-2">
          <select
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            className="bg-[#18181C] border border-[#27272A] rounded-xl px-4 py-2 text-sm text-white focus:outline-none focus:border-blue-500"
          >
            {categories.map((c) => (<option key={c.id} value={c.name}>{c.name}</option>))}
          </select>
          <button onClick={() => setIsModalOpen(true)}
            className="bg-blue-600 hover:bg-blue-500 text-white text-sm font-medium px-4 py-2 rounded-xl flex items-center gap-2 transition-all shadow-[0_0_15px_rgba(59,130,246,0.3)]">
            <Plus className="w-4 h-4" /> Add Task
          </button>
        </div>
      </header>

      <DragDropContext onDragEnd={onDragEnd}>
        <div className="flex gap-4 md:gap-6 h-full items-start overflow-x-auto pb-10 custom-scrollbar snap-x snap-mandatory touch-pan-x overscroll-x-contain">
          {columns.map((col) => {
            const columnTasks = itemsInCategory.filter((i) => (i.status || 'Not Started').toLowerCase() === col.toLowerCase());
            const style = resolvePillStyle(col, colorMap);
            const dotStyle = style ? { backgroundColor: style.color } : undefined;
            return (
              <div key={col} className="w-[280px] md:w-80 shrink-0 flex flex-col bg-[#121215] border border-[#27272A] rounded-2xl max-h-[calc(100vh-160px)] shadow-lg">
                <div className="p-4 border-b border-[#27272A] flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <div className={`w-2 h-2 rounded-full ${!style ? getPillClass(col, true) : ''}`} style={dotStyle} />
                    <h2 className="text-sm font-semibold text-white">{col}</h2>
                    <span className="text-xs text-zinc-400 bg-[#18181C] border border-[#27272A] px-2 py-0.5 rounded-md font-mono">{columnTasks.length}</span>
                  </div>
                </div>
                <Droppable droppableId={col}>
                  {(provided, snapshot) => (
                    <div ref={provided.innerRef} {...provided.droppableProps}
                      className={`flex-1 overflow-y-auto p-3 space-y-3 custom-scrollbar transition-colors ${snapshot.isDraggingOver ? 'bg-[#18181C]/50' : ''}`}>
                      {columnTasks.map((task, index) => (
                        <Draggable key={task.id} draggableId={task.id} index={index}>
                          {(provided, snapshot) => (
                            <div ref={provided.innerRef} {...provided.draggableProps}
                              className={`bg-[#18181C] border rounded-xl p-3.5 transition-all ${snapshot.isDragging ? 'border-blue-500 shadow-2xl scale-[1.02]' : 'border-[#27272A] hover:border-zinc-600'}`}>
                              <div className="flex items-start gap-2 mb-3">
                                <h3 className="text-sm font-semibold text-zinc-200 line-clamp-2 flex-1">{task.title || 'Untitled'}</h3>
                                <span {...provided.dragHandleProps} className="cursor-grab active:cursor-grabbing text-zinc-500 hover:text-zinc-300 p-1 rounded shrink-0" title="Drag">
                                  <GripVertical className="w-3.5 h-3.5" />
                                </span>
                              </div>
                              <span className="text-[10px] text-zinc-400 bg-[#121215] border border-[#27272A] px-2 py-1 rounded-md">{task.category || 'GENERAL'}</span>
                            </div>
                          )}
                        </Draggable>
                      ))}
                      {provided.placeholder}
                    </div>
                  )}
                </Droppable>
              </div>
            );
          })}
        </div>
      </DragDropContext>
      <AddEventModal isOpen={isModalOpen} onClose={() => setIsModalOpen(false)} />
    </AppLayout>
  );
}