'use client';

import { useState } from 'react';
import { GripVertical, Info, Trash2, Check } from 'lucide-react';
import { NOTION_COLORS } from '@/lib/field-utils';
import React from 'react';

export type OptionItem = { name: string; color?: string };

function Pill({ name, color }: { name: string; color?: string }) {
  const c = color || '#9ca3af';
  return (
    <span
      className="inline-flex items-center px-2 py-0.5 rounded text-xs font-semibold border"
      style={{
        color: c,
        borderColor: c + '80',
        backgroundColor: c + '20',
      }}
    >
      {name}
    </span>
  );
}

export default function FieldOptionsEditor({
  value,
  onChange,
  groups,
}: {
  value: OptionItem[];
  onChange: (next: OptionItem[]) => void;
  groups?: { todo?: string[]; inProgress?: string[]; complete?: string[] };
}) {
  const [draft, setDraft] = useState('');
  const [editingIdx, setEditingIdx] = useState<number | null>(null);
  const [editName, setEditName] = useState('');
  const [dragIdx, setDragIdx] = useState<number | null>(null);
  const [overIdx, setOverIdx] = useState<number | null>(null);

  const addOption = () => {
    const name = draft.trim();
    if (!name) return;
    if (value.some((o) => o.name.toLowerCase() === name.toLowerCase())) {
      setDraft('');
      return;
    }
    const nextColor =
      NOTION_COLORS[(value.length + 4) % NOTION_COLORS.length].hex;
    onChange([...value, { name, color: nextColor }]);
    setDraft('');
  };

  const updateOption = (idx: number, patch: Partial<OptionItem>) => {
    onChange(value.map((o, i) => (i === idx ? { ...o, ...patch } : o)));
  };

  const deleteOption = (idx: number) => {
    onChange(value.filter((_, i) => i !== idx));
    if (editingIdx === idx) setEditingIdx(null);
  };

  const openEditor = (idx: number) => {
    if (editingIdx === idx) {
      setEditingIdx(null);
      return;
    }
    setEditingIdx(idx);
    setEditName(value[idx].name);
  };

  const saveEdit = (idx: number) => {
    const name = editName.trim();
    if (!name) return;
    if (value.some((o, i) => i !== idx && o.name.toLowerCase() === name.toLowerCase())) {
      return;
    }
    updateOption(idx, { name });
    setEditingIdx(null);
  };

  const onDragStart = (idx: number) => setDragIdx(idx);
  const onDragOver = (e: React.DragEvent, idx: number) => {
    e.preventDefault();
    setOverIdx(idx);
  };
  const onDrop = (idx: number) => {
    if (dragIdx === null || dragIdx === idx) {
      setDragIdx(null);
      setOverIdx(null);
      return;
    }
    const next = [...value];
    const [moved] = next.splice(dragIdx, 1);
    next.splice(idx, 0, moved);
    onChange(next);
    setDragIdx(null);
    setOverIdx(null);
  };

  return (
    <div className="space-y-2">
      {/* Add input */}
      <input
        type="text"
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            addOption();
          }
        }}
        placeholder="Select an option or create one"
        className="w-full bg-[#18181C] border border-[#27272A] rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-blue-500 placeholder-zinc-500"
      />

      {/* Option list */}
      {value.length > 0 && (
        <div className="border border-[#27272A] rounded-lg bg-[#18181C] overflow-hidden">
          {value.map((opt, idx) => {
            const groupOf = (name: string): string | null => {
              if (!groups) return null;
              if ((groups.todo || []).includes(name)) return 'To-do';
              if ((groups.inProgress || []).includes(name)) return 'In progress';
              if ((groups.complete || []).includes(name)) return 'Complete';
              return null;
            };
            const curGroup = groupOf(opt.name);
            const prevGroup = idx > 0 ? groupOf(value[idx - 1].name) : null;
            const showHeader = curGroup && curGroup !== prevGroup;
            const isEditing = editingIdx === idx;
            return (
              <React.Fragment key={`${opt.name}-${idx}`}>
                {showHeader && (
                  <div className="px-3 py-1 text-[9px] font-mono text-zinc-500 uppercase tracking-wider border-t border-[#27272A] first:border-t-0">
                    {curGroup}
                  </div>
                )}

                <div
                  className="border-b border-[#27272A] last:border-b-0"
                >
                  <div
                    draggable
                    onDragStart={() => onDragStart(idx)}
                    onDragOver={(e) => onDragOver(e, idx)}
                    onDrop={() => onDrop(idx)}
                    onDragEnd={() => {
                      setDragIdx(null);
                      setOverIdx(null);
                    }}
                    className={`flex items-center gap-2 px-2 py-1.5 transition-colors ${
                      overIdx === idx && dragIdx !== null && dragIdx !== idx
                        ? 'bg-blue-500/10 border-t-2 border-blue-500'
                        : 'hover:bg-[#222633]'
                    } ${dragIdx === idx ? 'opacity-40' : ''}`}
                  >
                    <span
                      className="cursor-grab active:cursor-grabbing text-zinc-600 hover:text-zinc-400 p-0.5"
                      title="Drag untuk urutkan"
                    >
                      <GripVertical className="w-3.5 h-3.5" />
                    </span>

                    <button
                      type="button"
                      onClick={() => openEditor(idx)}
                      className="flex-1 text-left"
                    >
                      <Pill name={opt.name} color={opt.color} />
                    </button>

                    <button
                      type="button"
                      onClick={() => openEditor(idx)}
                      className="text-zinc-500 hover:text-zinc-300 p-1"
                      title="Edit"
                    >
                      <Info className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  {isEditing && (
                    <div className="px-3 py-3 bg-[#0f0f12] border-t border-[#27272A]">
                      <input
                        type="text"
                        value={editName}
                        onChange={(e) => setEditName(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            saveEdit(idx);
                          }
                          if (e.key === 'Escape') setEditingIdx(null);
                        }}
                        className="w-full bg-[#18181C] border border-blue-500 rounded-lg px-3 py-1.5 text-sm text-white focus:outline-none mb-2"
                        autoFocus
                      />

                      <button
                        type="button"
                        onClick={() => deleteOption(idx)}
                        className="w-full flex items-center gap-2 px-3 py-1.5 text-xs text-rose-400 hover:bg-rose-500/10 rounded-lg transition-colors mb-2"
                      >
                        <Trash2 className="w-3.5 h-3.5" /> Delete
                      </button>

                      <div className="border-t border-[#27272A] pt-2">
                        <p className="text-[10px] font-bold text-zinc-500 mb-2 font-mono">
                          COLOURS
                        </p>
                        <div className="space-y-0.5 max-h-[180px] overflow-y-auto custom-scrollbar">
                          {NOTION_COLORS.map((c) => {
                            const isActive = opt.color === c.hex;
                            return (
                              <button
                                key={c.key}
                                type="button"
                                onClick={() => updateOption(idx, { color: c.hex })}
                                className="w-full flex items-center gap-2 px-2 py-1 rounded hover:bg-[#222633] transition-colors text-left"
                              >
                                <span
                                  className="w-4 h-4 rounded-sm border shrink-0"
                                  style={{
                                    backgroundColor: c.hex,
                                    borderColor: c.hex,
                                  }}
                                />
                                <span className="text-xs text-zinc-300 flex-1">
                                  {c.name}
                                </span>
                                {isActive && (
                                  <Check className="w-3.5 h-3.5 text-blue-400 shrink-0" />
                                )}
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => saveEdit(idx)}
                        className="w-full mt-3 bg-blue-600 hover:bg-blue-500 text-white text-xs font-medium py-1.5 rounded-lg transition-colors"
                      >
                        Simpan
                      </button>
                    </div>
                  )}
                </div>
              </React.Fragment>
            );
          })}
        </div>
      )}
    </div>
  );
}