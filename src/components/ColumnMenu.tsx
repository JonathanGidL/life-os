'use client';

import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import {
  Edit3, Pin, PinOff, Calculator, ArrowLeft, ArrowRight, Copy, Trash2,
  EyeOff, WrapText, ArrowUp, ArrowDown, Layers, Filter,
} from 'lucide-react';

export type ColumnMenuAction =
  | 'edit' | 'freeze' | 'unfreeze' | 'calculate'
  | 'insert_left' | 'insert_right' | 'duplicate' | 'delete'
  | 'hide' | 'wrap' | 'sort_asc' | 'sort_desc' | 'group_by' | 'filter';

type Props = {
  anchor: { x: number; y: number } | null;
  columnName: string;
  columnKind: 'checkbox' | 'name' | 'status' | 'date' | 'field';
  isFrozen: boolean;
  isWrapped: boolean;
  isGrouped: boolean;
  onAction: (action: ColumnMenuAction) => void;
  onClose: () => void;
};

export default function ColumnMenu({
  anchor, columnName, columnKind, isFrozen, isWrapped, isGrouped, onAction, onClose,
}: Props) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!anchor) return;
    const onDown = (e: MouseEvent) => {
      if (ref.current?.contains(e.target as Node)) return;
      onClose();
    };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    const onScroll = (e: Event) => {
      const t = e.target as Node | null;
      if (t && ref.current?.contains(t)) return;
      onClose();
    };
    window.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey);
    window.addEventListener('scroll', onScroll, true);
    return () => {
      window.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('scroll', onScroll, true);
    };
  }, [anchor, onClose]);

  if (!anchor || typeof document === 'undefined') return null;
  if (columnKind === 'checkbox') return null;

  const MENU_W = 260;
  const EST_H = 520;
  const left = Math.max(8, Math.min(anchor.x, window.innerWidth - MENU_W - 8));
  const top = anchor.y + EST_H > window.innerHeight
    ? Math.max(8, anchor.y - EST_H - 8)
    : anchor.y;

  const itemCls =
    'w-full text-left px-3 py-2 text-xs text-zinc-300 hover:bg-[#222633] flex items-center gap-2.5 transition-colors';
  const divider = <div className="h-px bg-[#2A2E3A] my-1" />;
  const isField = columnKind === 'field';
  const isStatus = columnKind === 'status';

  return createPortal(
    <div ref={ref} style={{ position: 'fixed', left, top, zIndex: 9999, width: MENU_W }}>
      <div className="bg-[#18181C] border border-[#2E323F] rounded-xl shadow-2xl overflow-hidden py-1">
        <div className="px-3 py-2 border-b border-[#2A2E3A] mb-1">
          <p className="text-[9px] font-mono text-zinc-500 uppercase tracking-wider">Column</p>
          <p className="text-sm font-semibold text-white truncate">{columnName}</p>
        </div>

        {(isField || isStatus) && (
          <button className={itemCls} onClick={() => { onAction('edit'); onClose(); }}>
            <Edit3 className="w-3.5 h-3.5 text-zinc-500" /> Edit property
          </button>
        )}

        {isFrozen ? (
          <button className={itemCls} onClick={() => { onAction('unfreeze'); onClose(); }}>
            <PinOff className="w-3.5 h-3.5 text-blue-400" /> Unfreeze
          </button>
        ) : (
          <button className={itemCls} onClick={() => { onAction('freeze'); onClose(); }}>
            <Pin className="w-3.5 h-3.5 text-zinc-500" /> Freeze
          </button>
        )}

        <button className={itemCls} onClick={() => { onAction('sort_asc'); onClose(); }}>
          <ArrowUp className="w-3.5 h-3.5 text-zinc-500" /> Sort ascending
        </button>
        <button className={itemCls} onClick={() => { onAction('sort_desc'); onClose(); }}>
          <ArrowDown className="w-3.5 h-3.5 text-zinc-500" /> Sort descending
        </button>

        <button className={itemCls} onClick={() => { onAction('group_by'); onClose(); }}>
          <Layers className="w-3.5 h-3.5 text-zinc-500" />
          {isGrouped ? 'Ungroup' : 'Group by this column'}
        </button>

        <button className={itemCls} onClick={() => { onAction('filter'); onClose(); }}>
          <Filter className="w-3.5 h-3.5 text-zinc-500" /> Filter by this column
        </button>

        <button className={itemCls} onClick={() => { onAction('wrap'); onClose(); }}>
          <WrapText className="w-3.5 h-3.5 text-zinc-500" />
          {isWrapped ? 'Unwrap content' : 'Wrap content'}
        </button>

        <button className={itemCls} onClick={() => { onAction('hide'); onClose(); }}>
          <EyeOff className="w-3.5 h-3.5 text-zinc-500" /> Hide column
        </button>

        <button className={itemCls} onClick={() => { onAction('calculate'); onClose(); }}>
          <Calculator className="w-3.5 h-3.5 text-zinc-500" /> Calculate
        </button>

        {isField && (
          <>
            {divider}
            <button className={itemCls} onClick={() => { onAction('insert_left'); onClose(); }}>
              <ArrowLeft className="w-3.5 h-3.5 text-zinc-500" /> Insert left
            </button>
            <button className={itemCls} onClick={() => { onAction('insert_right'); onClose(); }}>
              <ArrowRight className="w-3.5 h-3.5 text-zinc-500" /> Insert right
            </button>
            <button className={itemCls} onClick={() => { onAction('duplicate'); onClose(); }}>
              <Copy className="w-3.5 h-3.5 text-zinc-500" /> Duplicate property
            </button>
            {divider}
            <button
              className={`${itemCls} text-rose-400 hover:bg-rose-500/10`}
              onClick={() => { onAction('delete'); onClose(); }}
            >
              <Trash2 className="w-3.5 h-3.5" /> Delete property
            </button>
          </>
        )}
      </div>
    </div>,
    document.body
  );
}