'use client';

import { useState } from 'react';
import { Plus, Trash2, X, Palette, GripVertical, Info } from 'lucide-react';
import { v4 as uuidv4 } from 'uuid';
import { NOTION_COLORS } from '@/lib/field-utils';
import {
  type ColorRule, type ColumnKindForColor,
  getColorOperators, getDefaultColorOperator, getValueKindForOperator,
} from '@/lib/conditional-color';

export type ColorColumn = {
  key: string;
  label: string;
  kind: ColumnKindForColor;
  hasOptions: boolean;
};

type Props = {
  open: boolean;
  onClose: () => void;
  rules: ColorRule[];
  columns: ColorColumn[];
  onChange: (rules: ColorRule[]) => void;
};

export default function ConditionalColorModal({ open, onClose, rules, columns, onChange }: Props) {
  const [dragIdx, setDragIdx] = useState<number | null>(null);
  const [overIdx, setOverIdx] = useState<number | null>(null);

  if (!open) return null;

  const update = (id: string, patch: Partial<ColorRule>) => {
    onChange(rules.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  };

  const remove = (id: string) => onChange(rules.filter((r) => r.id !== id));

  const add = () => {
    const col = columns[0];
    if (!col) return;
    onChange([
      ...rules,
      {
        id: uuidv4(),
        columnKey: col.key,
        operator: getDefaultColorOperator(col.kind),
        value: '',
        color: NOTION_COLORS[4].hex,
        applyTo: 'row',
      },
    ]);
  };

  const move = (from: number, to: number) => {
    if (from === to || from < 0 || to < 0 || from >= rules.length || to >= rules.length) return;
    const next = [...rules];
    const [moved] = next.splice(from, 1);
    next.splice(to, 0, moved);
    onChange(next);
  };

  return (
    <div
      className="fixed inset-0 bg-black/60 backdrop-blur-sm z-[110] flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="bg-[#121215] border border-[#27272A] rounded-2xl w-full max-w-2xl shadow-2xl max-h-[90vh] overflow-y-auto custom-scrollbar"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-[#27272A] sticky top-0 bg-[#121215] z-10">
          <div className="flex items-center gap-2">
            <Palette className="w-4 h-4 text-blue-400" />
            <h2 className="text-base font-bold text-white">Conditional colour</h2>
          </div>
          <button onClick={onClose} className="text-zinc-400 hover:text-white">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-3">
          {rules.length > 1 && (
            <div className="flex items-start gap-2 p-2.5 rounded-lg bg-blue-500/[0.06] border border-blue-500/20 text-[11px] text-blue-300/90">
              <Info className="w-3.5 h-3.5 shrink-0 mt-0.5" />
              <span>
                Rule pertama yang cocok akan dipakai (first-match). Tarik pegangan{' '}
                <GripVertical className="inline w-3 h-3 -mt-0.5" /> untuk mengubah urutan prioritas.
              </span>
            </div>
          )}

          {rules.length === 0 ? (
            <p className="text-xs text-zinc-500 py-2">
              Belum ada rule warna. Tambahkan untuk mewarnai baris atau kolom secara otomatis.
            </p>
          ) : rules.map((rule, idx) => {
            const col = columns.find((c) => c.key === rule.columnKey) || columns[0];
            const kind = col?.kind || 'text';
            const ops = getColorOperators(kind);
            const valueKind = getValueKindForOperator(kind, rule.operator);
            const isMatchOption = rule.color === '__match_option__';
            const isDragging = dragIdx === idx;
            const isDropTarget = overIdx === idx && dragIdx !== null && dragIdx !== idx;
            const isDropAfter = isDropTarget && dragIdx !== null && dragIdx < idx;

            return (
              <div
                key={rule.id}
                onDragOver={(e) => {
                  if (dragIdx === null) return;
                  e.preventDefault();
                  if (overIdx !== idx) setOverIdx(idx);
                }}
                onDragLeave={() => {
                  setOverIdx((cur) => (cur === idx ? null : cur));
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  if (dragIdx === null) return;
                  move(dragIdx, idx);
                  setDragIdx(null);
                  setOverIdx(null);
                }}
                className={`relative bg-[#18181C] border rounded-xl p-3 space-y-2.5 transition-all ${
                  isDragging ? 'opacity-40 border-zinc-600' : 'border-[#27272A]'
                } ${isDropTarget ? 'border-blue-500' : ''}`}
              >
                {isDropTarget && (
                  <div
                    className={`absolute left-2 right-2 h-0.5 rounded-full bg-blue-500 shadow-[0_0_8px_rgba(59,130,246,0.8)] ${
                      isDropAfter ? '-bottom-1.5' : '-top-1.5'
                    }`}
                  />
                )}

                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span
                      draggable
                      onDragStart={(e) => {
                        e.stopPropagation();
                        setDragIdx(idx);
                        e.dataTransfer.effectAllowed = 'move';
                        e.dataTransfer.setData('text/plain', rule.id);
                      }}
                      onDragEnd={() => {
                        setDragIdx(null);
                        setOverIdx(null);
                      }}
                      className="cursor-grab active:cursor-grabbing text-zinc-600 hover:text-zinc-300 p-0.5"
                      title="Tarik untuk mengubah urutan"
                    >
                      <GripVertical className="w-4 h-4" />
                    </span>
                    <span className="text-[10px] font-mono text-zinc-500 uppercase tracking-wider">
                      Rule {idx + 1}
                    </span>
                    {idx === 0 && rules.length > 1 && (
                      <span className="text-[9px] font-mono px-1.5 py-0.5 rounded bg-blue-500/15 text-blue-300 border border-blue-500/30">
                        PRIORITAS
                      </span>
                    )}
                  </div>
                  <button
                    onClick={() => remove(rule.id)}
                    className="text-zinc-500 hover:text-rose-500 p-1"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>

                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-xs text-zinc-500">If</span>
                  <select
                    value={rule.columnKey}
                    onChange={(e) => {
                      const newCol = columns.find((c) => c.key === e.target.value) || columns[0];
                      update(rule.id, {
                        columnKey: e.target.value,
                        operator: getDefaultColorOperator(newCol.kind),
                        value: '',
                      });
                    }}
                    className="bg-[#121215] border border-[#27272A] rounded-lg px-2 py-1.5 text-xs text-zinc-200 focus:outline-none focus:border-blue-500 max-w-[180px]"
                  >
                    {columns.map((c) => (
                      <option key={c.key} value={c.key}>{c.label}</option>
                    ))}
                  </select>

                  <select
                    value={rule.operator}
                    onChange={(e) => update(rule.id, { operator: e.target.value, value: '' })}
                    className="bg-[#121215] border border-[#27272A] rounded-lg px-2 py-1.5 text-xs text-zinc-200 focus:outline-none focus:border-blue-500"
                  >
                    {ops.map((op) => (
                      <option key={op.value} value={op.value}>{op.label}</option>
                    ))}
                  </select>

                  {valueKind === 'text' && (
                    <input
                      type="text"
                      value={rule.value}
                      onChange={(e) => update(rule.id, { value: e.target.value })}
                      placeholder="Value"
                      className="flex-1 min-w-[120px] bg-[#121215] border border-[#27272A] rounded-lg px-3 py-1.5 text-xs text-zinc-200 focus:outline-none focus:border-blue-500"
                    />
                  )}
                  {valueKind === 'number' && (
                    <input
                      type="number"
                      value={rule.value}
                      onChange={(e) => update(rule.id, { value: e.target.value })}
                      placeholder="Angka"
                      className="w-[100px] bg-[#121215] border border-[#27272A] rounded-lg px-3 py-1.5 text-xs text-zinc-200 focus:outline-none focus:border-blue-500"
                    />
                  )}
                  {valueKind === 'date' && (
                    <input
                      type="date"
                      value={rule.value}
                      onChange={(e) => update(rule.id, { value: e.target.value })}
                      className="w-[140px] bg-[#121215] border border-[#27272A] rounded-lg px-3 py-1.5 text-xs text-zinc-200 focus:outline-none focus:border-blue-500 [color-scheme:dark]"
                    />
                  )}
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-xs text-zinc-500">Color</span>
                    <div className="flex gap-1 flex-wrap">
                      {NOTION_COLORS.map((c) => {
                        const active = rule.color === c.hex;
                        return (
                          <button
                            key={c.key}
                            onClick={() => update(rule.id, { color: c.hex })}
                            className={`w-6 h-6 rounded-md border-2 transition-transform hover:scale-110 ${
                              active ? 'border-white ring-2 ring-white/30' : 'border-transparent'
                            }`}
                            style={{ backgroundColor: c.hex }}
                            title={c.name}
                          />
                        );
                      })}
                    </div>
                  </div>

                  {col?.hasOptions && (
                    <button
                      onClick={() => update(rule.id, { color: '__match_option__' })}
                      className={`flex items-center gap-1.5 px-2 py-1 rounded-md text-[10px] transition-colors ${
                        isMatchOption
                          ? 'bg-blue-500/20 text-blue-300 border border-blue-500/30'
                          : 'bg-[#121215] text-zinc-400 border border-[#27272A] hover:text-zinc-200'
                      }`}
                    >
                      Match option color (auto from option)
                    </button>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  <span className="text-xs text-zinc-500">Apply to</span>
                  <select
                    value={rule.applyTo}
                    onChange={(e) =>
                      update(rule.id, { applyTo: e.target.value as 'row' | 'cell' })
                    }
                    className="bg-[#121215] border border-[#27272A] rounded-lg px-2 py-1.5 text-xs text-zinc-200 focus:outline-none focus:border-blue-500"
                  >
                    <option value="row">Entire row</option>
                    <option value="cell">Cell ({col?.label})</option>
                  </select>
                </div>
              </div>
            );
          })}

          <button
            onClick={add}
            className="w-full flex items-center justify-center gap-2 py-2 rounded-xl border border-dashed border-[#3A4150] text-zinc-400 hover:text-white text-xs"
          >
            <Plus className="w-3.5 h-3.5" /> Add another
          </button>

          <div className="pt-3 border-t border-[#27272A] flex justify-end">
            <button
              onClick={onClose}
              className="px-4 py-1.5 rounded-lg text-xs font-medium bg-blue-600 hover:bg-blue-500 text-white transition-colors"
            >
              Done
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}