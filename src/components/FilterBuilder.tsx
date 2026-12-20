'use client';

import { Plus, Trash2, X, Filter } from 'lucide-react';
import type { Field } from '@/lib/db';
import { v4 as uuidv4 } from 'uuid';

export type FilterRule = {
  id: string;
  columnKey: string;
  operator: string;
  value: string;
};

export type FilterMatchMode = 'all' | 'any';

export type FilterColumn = {
  key: string;
  label: string;
  kind: 'text' | 'number' | 'date';
  field?: Field;
};

export function getFilterOperators(kind: 'text' | 'number' | 'date') {
  if (kind === 'number') {
    return [
      { value: 'equals', label: 'Equals' },
      { value: 'not_equals', label: 'Does not equal' },
      { value: 'gt', label: 'Greater than' },
      { value: 'gte', label: 'Greater or equal' },
      { value: 'lt', label: 'Less than' },
      { value: 'lte', label: 'Less or equal' },
      { value: 'empty', label: 'Is empty' },
      { value: 'not_empty', label: 'Is not empty' },
    ];
  }
  if (kind === 'date') {
    return [
      { value: 'before', label: 'Is before' },
      { value: 'after', label: 'Is after' },
      { value: 'on', label: 'Is on' },
      { value: 'empty', label: 'Is empty' },
      { value: 'not_empty', label: 'Is not empty' },
    ];
  }
  return [
    { value: 'contains', label: 'Contains' },
    { value: 'not_contains', label: 'Does not contain' },
    { value: 'equals', label: 'Equals' },
    { value: 'not_equals', label: 'Does not equal' },
    { value: 'starts_with', label: 'Starts with' },
    { value: 'ends_with', label: 'Ends with' },
    { value: 'empty', label: 'Is empty' },
    { value: 'not_empty', label: 'Is not empty' },
  ];
}

export function getDefaultFilterOperator(kind: 'text' | 'number' | 'date') {
  if (kind === 'number') return 'equals';
  if (kind === 'date') return 'on';
  return 'contains';
}

type Props = {
  open: boolean;
  onClose: () => void;
  columns: FilterColumn[];
  rules: FilterRule[];
  matchMode: FilterMatchMode;
  onChange: (rules: FilterRule[], mode: FilterMatchMode) => void;
};

export default function FilterBuilder({
  open, onClose, columns, rules, matchMode, onChange,
}: Props) {
  if (!open) return null;

  const updateRule = (id: string, patch: Partial<FilterRule>) => {
    onChange(rules.map((r) => (r.id === id ? { ...r, ...patch } : r)), matchMode);
  };

  const removeRule = (id: string) => {
    onChange(rules.filter((r) => r.id !== id), matchMode);
  };

  const addRule = () => {
    const col = columns[0];
    if (!col) return;
    onChange(
      [
        ...rules,
        {
          id: uuidv4(),
          columnKey: col.key,
          operator: getDefaultFilterOperator(col.kind),
          value: '',
        },
      ],
      matchMode
    );
  };

  return (
    <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-[110] flex items-center justify-center p-4" onClick={onClose}>
      <div
        className="bg-[#121215] border border-[#27272A] rounded-2xl w-full max-w-2xl shadow-2xl max-h-[90vh] overflow-y-auto custom-scrollbar"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-[#27272A]">
          <div className="flex items-center gap-2">
            <Filter className="w-4 h-4 text-blue-400" />
            <h2 className="text-base font-bold text-white">Filter</h2>
          </div>
          <button onClick={onClose} className="text-zinc-400 hover:text-white">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-3">
          <div className="flex items-center gap-2 text-xs text-zinc-400">
            <span>Match</span>
            <select
              value={matchMode}
              onChange={(e) => onChange(rules, e.target.value as FilterMatchMode)}
              className="bg-[#18181C] border border-[#27272A] rounded-md px-2 py-1 text-xs text-zinc-200 focus:outline-none focus:border-blue-500"
            >
              <option value="all">all</option>
              <option value="any">any</option>
            </select>
            <span>of the following filters:</span>
          </div>

          {rules.length === 0 ? (
            <p className="text-xs text-zinc-500 py-2">Belum ada filter.</p>
          ) : (
            <div className="space-y-2">
              {rules.map((rule) => {
                const col = columns.find((c) => c.key === rule.columnKey) || columns[0];
                const kind = col?.kind || 'text';
                const ops = getFilterOperators(kind);
                const isValueHidden = rule.operator === 'empty' || rule.operator === 'not_empty';

                return (
                  <div
                    key={rule.id}
                    className="flex flex-wrap items-center gap-2 bg-[#18181C] border border-[#27272A] rounded-xl p-2.5"
                  >
                    <span className="text-xs text-zinc-500">Where</span>

                    <select
                      value={rule.columnKey}
                      onChange={(e) => {
                        const newCol = columns.find((c) => c.key === e.target.value) || columns[0];
                        const newKind = newCol?.kind || 'text';
                        updateRule(rule.id, {
                          columnKey: e.target.value,
                          operator: getDefaultFilterOperator(newKind),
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
                      onChange={(e) => updateRule(rule.id, { operator: e.target.value })}
                      className="bg-[#121215] border border-[#27272A] rounded-lg px-2 py-1.5 text-xs text-zinc-200 focus:outline-none focus:border-blue-500"
                    >
                      {ops.map((op) => (
                        <option key={op.value} value={op.value}>{op.label}</option>
                      ))}
                    </select>

                    {!isValueHidden && (
                      <input
                        type={kind === 'date' ? 'date' : kind === 'number' ? 'number' : 'text'}
                        value={rule.value}
                        onChange={(e) => updateRule(rule.id, { value: e.target.value })}
                        placeholder="Value"
                        className={`flex-1 min-w-[140px] bg-[#121215] border border-[#27272A] rounded-lg px-3 py-1.5 text-xs text-zinc-200 focus:outline-none focus:border-blue-500 ${
                          kind === 'date' ? '[color-scheme:dark]' : ''
                        }`}
                      />
                    )}

                    <button
                      onClick={() => removeRule(rule.id)}
                      className="text-zinc-500 hover:text-rose-500 p-1"
                      title="Hapus rule"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                );
              })}
            </div>
          )}

          <button
            onClick={addRule}
            className="flex items-center gap-2 text-xs text-zinc-300 hover:text-white transition-colors"
          >
            <Plus className="w-3.5 h-3.5" /> Add filter rule
          </button>

          <div className="pt-3 border-t border-[#27272A] flex items-center justify-between">
            <button
              onClick={() => onChange([], matchMode)}
              className="flex items-center gap-2 text-xs text-rose-400 hover:text-rose-300 transition-colors"
            >
              <Trash2 className="w-3.5 h-3.5" /> Delete filter
            </button>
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