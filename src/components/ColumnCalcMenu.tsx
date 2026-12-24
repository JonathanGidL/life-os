'use client';

import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronRight } from 'lucide-react';
import { getCalcGroups, type CalcFieldKind, type CalcKey } from '@/lib/column-calc';

type Props = {
  anchor: { x: number; y: number } | null;
  kind: CalcFieldKind;
  current: CalcKey;
  onSelect: (key: CalcKey) => void;
  onClose: () => void;
};

export default function ColumnCalcMenu({ anchor, kind, current, onSelect, onClose }: Props) {
  const [openGroup, setOpenGroup] = useState<string | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!anchor) return;
    const onDown = (e: MouseEvent) => {
      if (menuRef.current && menuRef.current.contains(e.target as Node)) return;
      onClose();
    };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    const onScroll = (e: Event) => {
      const t = e.target as Node | null;
      if (t && menuRef.current?.contains(t)) return;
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

  useEffect(() => { if (anchor) setOpenGroup(null); }, [anchor]);

  if (!anchor || typeof document === 'undefined') return null;

  const groups = getCalcGroups(kind);
  const MENU_W = 200;
  const SUB_W = 200;
  const EST_H = 280;

  const flipSub = anchor.x > window.innerWidth - (MENU_W + SUB_W + 40);
  const left = Math.max(8, Math.min(anchor.x, window.innerWidth - MENU_W - 8));
  const top = anchor.y + EST_H > window.innerHeight - 8
    ? Math.max(8, anchor.y - EST_H - 6)
    : anchor.y;

  return createPortal(
    <div ref={menuRef} style={{ position: 'fixed', left, top, zIndex: 9999 }}>
      <div className="bg-[#18181C] border border-[#2E323F] rounded-xl shadow-2xl overflow-visible min-w-[200px]">
        <button
          onClick={() => { onSelect('none'); onClose(); }}
          className="w-full text-left px-3 py-2 text-xs text-zinc-300 hover:bg-[#222633] flex items-center justify-between rounded-t-xl"
        >
          <span>None</span>
          {current === 'none' && <Check className="w-3.5 h-3.5 text-blue-400" />}
        </button>

        {groups.map((g) => (
          <div
            key={g.label}
            className="relative"
            onMouseEnter={() => setOpenGroup(g.label)}
            onMouseLeave={() => setOpenGroup((cur) => (cur === g.label ? null : cur))}
          >
            <button
              onClick={() => setOpenGroup(openGroup === g.label ? null : g.label)}
              className="w-full text-left px-3 py-2 text-xs text-zinc-300 hover:bg-[#222633] flex items-center justify-between"
            >
              <span>{g.label}</span>
              <ChevronRight className="w-3.5 h-3.5 text-zinc-500" />
            </button>

            {openGroup === g.label && (
              <div
                className={`absolute top-0 ${flipSub ? 'right-full mr-1' : 'left-full ml-1'} bg-[#18181C] border border-[#2E323F] rounded-xl shadow-2xl overflow-hidden min-w-[200px]`}
                onMouseLeave={() => setOpenGroup(null)}
              >
                {g.items.map((it) => (
                  <button
                    key={it.key}
                    onClick={() => { onSelect(it.key); onClose(); }}
                    className="w-full text-left px-3 py-2 text-xs text-zinc-300 hover:bg-[#222633] flex items-center justify-between gap-3"
                  >
                    <span>{it.label}</span>
                    {current === it.key && <Check className="w-3.5 h-3.5 text-blue-400" />}
                  </button>
                ))}
              </div>
            )}
          </div>
        ))}
      </div>
    </div>,
    document.body
  );
}