'use client';

import { useLiveQuery } from 'dexie-react-hooks';
import { db, type Category } from '@/lib/db';
import { syncFromCloud } from '@/lib/sync';
import { X, Palette } from 'lucide-react';

export default function ManageCategoriesModal({
  open, onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const categories = useLiveQuery(() => db.categories.toArray()) || [];

  if (!open) return null;

  const updateColor = async (c: Category, color: string) => {
    await db.categories.update(c.id, { color, updated_at: new Date().toISOString() });
    if (c.gcalId) {
      await fetch('/api/sync/update-calendar', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          calendarId: c.gcalId,
          summary: `Orbit - ${c.name}`,
          backgroundColor: color,
        }),
      });
    }
    syncFromCloud();
  };

  return (
    <div
      className="fixed inset-0 bg-black/60 backdrop-blur-sm z-[110] flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="bg-[#121215] border border-[#27272A] rounded-2xl w-full max-w-lg shadow-2xl max-h-[90vh] overflow-y-auto custom-scrollbar"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-[#27272A] sticky top-0 bg-[#121215]">
          <div className="flex items-center gap-2">
            <Palette className="w-4 h-4 text-blue-400" />
            <h2 className="text-base font-bold text-white">Warna Kategori</h2>
          </div>
          <button onClick={onClose} className="text-zinc-400 hover:text-white">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-2">
          <p className="text-xs text-zinc-500 mb-3">
            Klik swatch warna di kiri untuk mengubah warna kategori. Warna ini dipakai di kalender event, mini calendar, dan dot kategori.
          </p>

          {categories.length === 0 ? (
            <p className="text-xs text-zinc-500 text-center py-6">Belum ada kategori.</p>
          ) : categories.map((c) => (
            <div
              key={c.id}
              className="flex items-center gap-3 p-2.5 bg-[#18181C] border border-[#27272A] rounded-xl"
            >
              <label
                className="relative w-9 h-9 rounded-lg border border-[#27272A] cursor-pointer overflow-hidden shrink-0 transition-transform active:scale-95"
                style={{ backgroundColor: c.color }}
                title="Klik untuk ganti warna"
              >
                <input
                  type="color"
                  value={c.color}
                  onChange={(e) => updateColor(c, e.target.value)}
                  className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                />
                <span className="pointer-events-none absolute inset-0 rounded-lg ring-1 ring-inset ring-white/10" />
              </label>

              <div className="flex-1 min-w-0">
                <p className="text-sm font-semibold text-white truncate">{c.name}</p>
                <p className="text-[10px] font-mono text-zinc-500">{c.color}</p>
              </div>

              <div
                className="w-16 h-6 rounded-md border hidden sm:block"
                style={{
                  backgroundColor: c.color + '33',
                  borderColor: c.color + '80',
                }}
                title="Preview warna di kalender"
              />
            </div>
          ))}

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