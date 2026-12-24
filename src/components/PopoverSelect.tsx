'use client';

import { useEffect, useRef, useState, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown, Plus, Search, Settings2 } from 'lucide-react';
import { getPillClass, resolvePillStyle } from '@/lib/field-utils';

type Props = {
  value: string | string[];
  options: string[];
  multi?: boolean;
  statusMode?: boolean;
  placeholder?: string;
  labels?: Record<string, string>;
  compact?: boolean;
  colorMap?: Record<string, string>;
  groups?: { todo?: string[]; inProgress?: string[]; complete?: string[] };
  onChange: (val: string | string[]) => void;
  onCreateOption?: (opt: string) => void | Promise<void>;
  onManageOptions?: () => void;
};

export default function PopoverSelect({
  value, options, multi = false, statusMode = false,
  placeholder = '-', labels, compact = false, colorMap, groups,
  onChange, onCreateOption, onManageOptions,
}: Props) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [coords, setCoords] = useState<{ top: number; left: number; width: number } | null>(null);
  const triggerRef = useRef<HTMLDivElement | null>(null);
  const popRef = useRef<HTMLDivElement | null>(null);

  const selectedArr = Array.isArray(value) ? value : value ? [value] : [];

  const openPopover = useCallback(() => {
    const el = triggerRef.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const width = Math.max(r.width, 240);
    const left = Math.min(r.left, window.innerWidth - width - 8);
    let top = r.bottom + 6;
    if (top + 340 > window.innerHeight) top = Math.max(8, r.top - 346);
    setCoords({ top, left, width });
    setOpen(true);
    setSearch('');
  }, []);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      const t = e.target as Node;
      if (popRef.current?.contains(t) || triggerRef.current?.contains(t)) return;
      setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    const onScroll = (e: Event) => {
      const t = e.target as Node | null;
      if (t && popRef.current?.contains(t)) return;
      setOpen(false);
    };
    window.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey);
    window.addEventListener('scroll', onScroll, true);
    return () => {
      window.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('scroll', onScroll, true);
    };
  }, [open]);

  const pick = async (opt: string, closeAfter = true) => {
    if (multi) {
      const next = selectedArr.includes(opt) ? selectedArr.filter((v) => v !== opt) : [...selectedArr, opt];
      onChange(next);
      if (closeAfter) setOpen(false);
    } else {
      onChange(opt);
      setOpen(false);
    }
  };

  const createOption = async () => {
    const trimmed = search.trim();
    if (!trimmed || !onCreateOption) return;
    if (!options.some((o) => o.toLowerCase() === trimmed.toLowerCase())) await onCreateOption(trimmed);
    await pick(trimmed);
    setSearch('');
  };

  const filtered = options.filter((o) => o.toLowerCase().includes(search.trim().toLowerCase()));
  const canCreate = search.trim() !== '' && !options.some((o) => o.toLowerCase() === search.trim().toLowerCase());

  const renderPill = (label: string, size: 'sm' | 'xs' = 'sm') => {
    const style = resolvePillStyle(label, colorMap);
    const base = size === 'sm' ? 'text-[11px] font-semibold px-2 py-0.5' : 'text-[10px] font-semibold px-1.5 py-0.5';
    const cls = style ? 'rounded border' : `rounded border ${getPillClass(label, statusMode)}`;
    return (
      <span className={`${base} ${cls} truncate max-w-[180px]`} style={style}>
        {labels?.[label] || label}
      </span>
    );
  };

  const renderOptionButton = (opt: string) => {
    const selected = selectedArr.includes(opt);
    return (
      <button
        key={opt}
        onClick={() => pick(opt)}
        className="w-full text-left px-2 py-1.5 rounded-md text-xs hover:bg-[#222633] flex items-center justify-between gap-2"
      >
        {renderPill(opt, 'xs')}
        {selected && <Check className="w-3.5 h-3.5 text-blue-400 shrink-0" />}
      </button>
    );
  };

  const renderGrouped = () => {
    if (!groups) return filtered.map(renderOptionButton);
    const hasSearch = search.trim() !== '';
    if (hasSearch) return filtered.map(renderOptionButton);

    const groupedSet = new Set([
      ...(groups.todo || []),
      ...(groups.inProgress || []),
      ...(groups.complete || []),
    ]);
    const ungrouped = options.filter((o) => !groupedSet.has(o));

    const groupDefs: { key: string; label: string; items: string[] }[] = [
      { key: 'todo', label: 'To-do', items: groups.todo || [] },
      { key: 'inProgress', label: 'In progress', items: groups.inProgress || [] },
      { key: 'complete', label: 'Complete', items: groups.complete || [] },
    ];

    return (
      <>
        {groupDefs.map((g) => {
          const items = g.items.filter((o) => options.includes(o));
          if (items.length === 0) return null;
          return (
            <div key={g.key} className="pt-1">
              <p className="px-2 py-1 text-[9px] font-mono text-zinc-500 uppercase tracking-wider">{g.label}</p>
              {items.map(renderOptionButton)}
            </div>
          );
        })}
        {ungrouped.length > 0 && (
          <div className="pt-1">
            <p className="px-2 py-1 text-[9px] font-mono text-zinc-500 uppercase tracking-wider">Other</p>
            {ungrouped.map(renderOptionButton)}
          </div>
        )}
      </>
    );
  };

  return (
    <>
      <div
        ref={triggerRef}
        onClick={openPopover}
        className={`flex items-center gap-1.5 cursor-pointer rounded-md border border-transparent hover:border-[#3A4150] transition-colors ${
          compact ? 'px-2 py-1 bg-[#18181C] border-[#27272A] text-xs min-w-[120px]' : 'px-1.5 py-0.5 min-h-[26px] w-full'
        }`}
      >
        {selectedArr.length === 0 ? (
          <span className="text-xs text-zinc-500">{placeholder}</span>
        ) : multi ? (
          <div className="flex flex-wrap gap-1">
            {selectedArr.slice(0, 3).map((v) => <span key={v}>{renderPill(v, 'xs')}</span>)}
            {selectedArr.length > 3 && <span className="text-[10px] text-zinc-400">+{selectedArr.length - 3}</span>}
          </div>
        ) : (
          renderPill(selectedArr[0])
        )}
        <ChevronDown className="w-3 h-3 text-zinc-500 ml-auto shrink-0" />
      </div>

      {open && coords && typeof document !== 'undefined' && createPortal(
        <div
          ref={popRef}
          style={{ position: 'fixed', top: coords.top, left: coords.left, width: coords.width, zIndex: 9999 }}
          className="bg-[#18181C] border border-[#2E323F] rounded-xl shadow-2xl overflow-hidden"
        >
          <div className="p-2 border-b border-[#2A2E3A] flex items-center gap-2">
            <Search className="w-3.5 h-3.5 text-zinc-500 shrink-0" />
            <input
              autoFocus
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter' && canCreate) createOption(); }}
              placeholder="Select an option or create one"
              className="bg-transparent text-xs text-zinc-200 focus:outline-none w-full placeholder-zinc-500"
            />
          </div>

          <div className="max-h-64 overflow-y-auto p-1.5 space-y-0.5 custom-scrollbar">
            {!multi && (
              <button
                onClick={() => { onChange(''); setOpen(false); }}
                className="w-full text-left px-2 py-1.5 rounded-md text-xs text-zinc-500 hover:bg-[#222633] flex items-center justify-between"
              >
                <span>-</span>
                {selectedArr.length === 0 && <Check className="w-3.5 h-3.5 text-blue-400" />}
              </button>
            )}

            {renderGrouped()}

            {canCreate && (
              <button
                onClick={createOption}
                className="w-full text-left px-2 py-1.5 rounded-md text-xs text-blue-300 hover:bg-blue-500/10 flex items-center gap-2"
              >
                <Plus className="w-3.5 h-3.5" /> Buat &quot;{search.trim()}&quot;
              </button>
            )}
            {filtered.length === 0 && !canCreate && (
              <p className="text-xs text-zinc-500 px-2 py-2">Tidak ada opsi.</p>
            )}
          </div>

          {onManageOptions && (
            <button
              onClick={() => { onManageOptions(); setOpen(false); }}
              className="w-full px-3 py-2 border-t border-[#2A2E3A] text-[11px] text-zinc-300 hover:bg-[#222633] flex items-center gap-2"
            >
              <Settings2 className="w-3.5 h-3.5" /> Manage options
            </button>
          )}
        </div>,
        document.body
      )}
    </>
  );
}