'use client';

import { useEffect, useState } from 'react';
import { X, Save, Trash2 } from 'lucide-react';
import { db, type Category } from '@/lib/db';
import { syncFromCloud } from '@/lib/sync';

export default function EditCategoryModal({
  open, onClose, category, onSave,
}: {
  open: boolean;
  onClose: () => void;
  category: Category | null;
  onSave: (newName: string, newColor: string) => Promise<void> | void;
}) {
  const [name, setName] = useState('');
  const [color, setColor] = useState('#3B82F6');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open && category) {
      setName(category.name);
      setColor(category.color || '#3B82F6');
    }
  }, [open, category]);

  if (!open || !category) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || saving) return;
    setSaving(true);

    const newName = name.trim();
    const oldName = category.name;

    try {
      await db.transaction('rw', db.categories, db.items, async () => {
        await db.categories.update(category.id, {
          name: newName,
          color,
          updated_at: new Date().toISOString(),
        });

        if (oldName !== newName) {
          await db.items.where('category').equals(oldName).modify((it: any) => {
            it.category = newName;
            it.updated_at = new Date().toISOString();
            it.sync_status = 'pending';
          });
        }
      });

      let gcalId = category.gcalId || null;
      if (gcalId) {
        await fetch('/api/sync/update-calendar', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            calendarId: gcalId,
            summary: `Orbit - ${newName}`,
            backgroundColor: color,
          }),
        });
      } else {
        const res = await fetch('/api/sync/create-calendar', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ categoryName: newName.toUpperCase(), color }),
        });
        const data = await res.json();
        if (data.success && data.gcalId) {
          gcalId = data.gcalId;
          await db.categories.update(category.id, { gcalId });
        }
      }

      await syncFromCloud();
      await onSave?.(newName, color);
      onClose();
    } catch (e: any) {
      alert('Gagal update kategori: ' + e.message);
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!category) return;
    if (!confirm(`Hapus kategori "${category.name}"? Semua item di kategori ini akan dipindah ke GENERAL dan di-sync ulang.`)) return;

    try {
      if (category.gcalId) {
        await fetch('/api/sync/delete-calendar', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ calendarId: category.gcalId }),
        });
      }

      const allCats = await db.categories.toArray();
      const fallback =
        allCats.find((c) => c.name.toUpperCase() === 'GENERAL') ||
        allCats.find((c) => c.id !== category.id);

      await db.transaction('rw', db.categories, db.items, async () => {
        if (fallback) {
          await db.items.where('category').equals(category.name).modify((it: any) => {
            it.category = fallback.name;
            it.gcal_event_id = null;
            it.gcal_calendar_id = null;
            it.updated_at = new Date().toISOString();
            it.sync_status = 'pending';
          });
        }
        await db.categories.delete(category.id);
      });

      await syncFromCloud();
      onClose();
    } catch (e: any) {
      alert('Gagal hapus kategori: ' + e.message);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-[100] flex items-center justify-center p-4">
      <div className="bg-[#121215] border border-[#27272A] rounded-2xl w-full max-w-sm p-6 shadow-2xl">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-lg font-semibold text-white">Edit Kategori</h2>
          <button onClick={onClose} className="text-zinc-400 hover:text-white"><X className="w-5 h-5" /></button>
        </div>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-bold text-zinc-500 mb-1.5 font-mono">NAMA KATEGORI</label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full bg-[#18181C] border border-[#27272A] rounded-xl px-4 py-2.5 text-sm text-white focus:outline-none focus:border-blue-500"
              autoFocus
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-zinc-500 mb-1.5 font-mono">WARNA</label>
            <div className="flex items-center gap-2">
              <label className="relative w-11 h-11 rounded-xl border border-[#27272A] cursor-pointer overflow-hidden shrink-0" style={{ backgroundColor: color }}>
                <input type="color" value={color} onChange={(e) => setColor(e.target.value)} className="absolute inset-0 w-full h-full opacity-0 cursor-pointer" />
              </label>
              <input
                type="text"
                value={color}
                onChange={(e) => setColor(e.target.value)}
                className="flex-1 bg-[#18181C] border border-[#27272A] rounded-xl px-4 py-2.5 text-sm text-white font-mono focus:outline-none focus:border-blue-500"
              />
            </div>
          </div>
          <button type="submit" disabled={saving} className="w-full bg-blue-600 hover:bg-blue-500 text-white font-semibold py-2.5 rounded-xl flex items-center justify-center gap-2 transition-colors disabled:opacity-50">
            <Save className="w-4 h-4" /> {saving ? 'Menyimpan...' : 'Simpan'}
          </button>
          <button type="button" onClick={handleDelete} className="w-full bg-rose-500/10 border border-rose-500/30 hover:bg-rose-500/20 text-rose-400 font-semibold py-2.5 rounded-xl flex items-center justify-center gap-2 transition-colors">
            <Trash2 className="w-4 h-4" /> Hapus Kategori
          </button>
        </form>
      </div>
    </div>
  );
}